from datetime import UTC, datetime
from typing import Annotated, Any

import httpx
import redis
from fastapi import Depends, FastAPI, Header, HTTPException, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.ai.analyzer import resolve_llm_config
from app.ai.copilot import list_tools_for_user, run_copilot_turn
from app.ai.router import build_slice3_router
from app.config import settings
from app.core.router import build_core_router
from app.db import get_db
from app.harbourline.router import build_harbourline_router
from app.models import (
    COMPANY_ROLES,
    CORE_ROLES,
    CompanyCampaign,
    CoreApiKey,
    SessionToken,
    User,
    UserRole,
    WorkerHeartbeat,
)
from app.security import create_raw_token, hash_token, session_expiry, verify_password

app = FastAPI(title="Adaptive Web Data Collection Platform", version="2.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.cors_origins.split(",") if o.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DbSession = Annotated[Session, Depends(get_db)]
AuthHeader = Annotated[str | None, Header()]
ApiKeyHeader = Annotated[str | None, Header(alias="X-API-Key")]


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=80)
    password: str = Field(min_length=1, max_length=128)


class UserProfile(BaseModel):
    id: str
    username: str
    display_name: str
    role: str
    company_id: str | None
    company_name: str | None
    allowed_workspaces: list[str]


class LoginResponse(BaseModel):
    token: str
    user: UserProfile


class HealthResponse(BaseModel):
    status: str
    database: str
    redis: str
    timestamp: datetime


class WorkerItem(BaseModel):
    instance_id: str
    hostname: str
    status: str
    last_heartbeat_at: datetime


class CoreOverviewResponse(BaseModel):
    status: str
    database: str
    redis: str
    active_workers: list[WorkerItem]


class CampaignCreateRequest(BaseModel):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=160)]
    market: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=2, max_length=64)
    ] = "Hong Kong"
    budget_hkd: int = Field(ge=1000, le=10_000_000)


class CampaignItem(BaseModel):
    id: str
    company_id: str
    title: str
    market: str
    budget_hkd: int
    status: str
    created_at: datetime


def serialize_user(user: User) -> UserProfile:
    role_enum = UserRole(user.role)
    allowed = ["core"] if role_enum in CORE_ROLES else ["harbourline"]
    return UserProfile(
        id=user.id,
        username=user.username,
        display_name=user.display_name,
        role=user.role,
        company_id=user.company_id,
        company_name=user.company.name if user.company else None,
        allowed_workspaces=allowed,
    )


def extract_token(
    request: Request,
    authorization: str | None,
    x_api_key: str | None = None,
) -> str | None:
    api_key = (x_api_key or request.headers.get("x-api-key") or "").strip()
    if api_key:
        return api_key
    if authorization and authorization.lower().startswith("bearer "):
        return authorization.split(" ", 1)[1].strip()
    return request.cookies.get(settings.session_cookie_name)


def get_current_user(
    request: Request,
    db: DbSession,
    authorization: AuthHeader = None,
    x_api_key: ApiKeyHeader = None,
) -> User:
    raw_token = extract_token(request, authorization, x_api_key)
    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
        )

    if raw_token.startswith("sk_core_"):
        key_row = db.scalar(select(CoreApiKey).where(CoreApiKey.key_hash == hash_token(raw_token)))
        if key_row is None or key_row.revoked_at is not None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or revoked API key",
            )
        user = db.get(User, key_row.created_by_user_id)
        if not user or not user.is_active:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Inactive user")
        if UserRole(user.role) not in CORE_ROLES:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Collection Core access requires operator or admin role",
            )
        key_row.usage_count += 1
        key_row.last_used_at = datetime.now(UTC)
        db.commit()
        db.refresh(user)
        return user

    session_row = db.get(SessionToken, hash_token(raw_token))
    if session_row is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid session")

    expires_at = session_row.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=UTC)
    if expires_at <= datetime.now(UTC):
        db.delete(session_row)
        db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session expired")

    user = session_row.user
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Inactive user")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_core_user(user: CurrentUser) -> User:
    if UserRole(user.role) not in CORE_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Collection Core access requires operator or admin role",
        )
    return user


def require_company_user(user: CurrentUser) -> User:
    if UserRole(user.role) not in COMPANY_ROLES or not user.company_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Harbourline access requires company membership",
        )
    return user


CoreUser = Annotated[User, Depends(require_core_user)]
CompanyUser = Annotated[User, Depends(require_company_user)]


def check_redis() -> str:
    try:
        with redis.from_url(settings.redis_url, socket_connect_timeout=1.5) as client:
            client.ping()
        return "ok"
    except Exception:
        return "unavailable"


@app.get("/api/health", response_model=HealthResponse)
def health(db: DbSession) -> HealthResponse:
    db_status = "ok"
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        db_status = "unavailable"
    redis_status = check_redis()
    overall = "ok" if db_status == "ok" and redis_status == "ok" else "degraded"
    return HealthResponse(
        status=overall,
        database=db_status,
        redis=redis_status,
        timestamp=datetime.now(UTC),
    )


@app.post("/api/auth/login", response_model=LoginResponse)
def login(payload: LoginRequest, response: Response, db: DbSession) -> LoginResponse:
    user = db.scalar(select(User).where(User.username == payload.username))
    valid = (
        user is not None
        and user.is_active
        and verify_password(payload.password, user.password_hash)
    )
    if not valid or user is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")

    raw_token = create_raw_token()
    db.add(
        SessionToken(
            token_hash=hash_token(raw_token),
            user_id=user.id,
            expires_at=session_expiry(),
        )
    )
    db.commit()
    db.refresh(user)

    response.set_cookie(
        key=settings.session_cookie_name,
        value=raw_token,
        httponly=True,
        samesite="lax",
        max_age=settings.session_ttl_hours * 3600,
    )
    return LoginResponse(token=raw_token, user=serialize_user(user))


@app.post("/api/auth/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    request: Request,
    response: Response,
    db: DbSession,
    authorization: AuthHeader = None,
) -> None:
    raw_token = extract_token(request, authorization)
    if raw_token and not raw_token.startswith("sk_core_"):
        row = db.get(SessionToken, hash_token(raw_token))
        if row:
            db.delete(row)
            db.commit()
    response.delete_cookie(settings.session_cookie_name)


@app.get("/api/auth/me", response_model=UserProfile)
def me(user: CurrentUser) -> UserProfile:
    return serialize_user(user)


@app.get("/api/core/overview", response_model=CoreOverviewResponse)
def core_overview(_: CoreUser, db: DbSession) -> CoreOverviewResponse:
    workers = db.scalars(
        select(WorkerHeartbeat).order_by(WorkerHeartbeat.last_heartbeat_at.desc())
    ).all()
    redis_status = check_redis()
    return CoreOverviewResponse(
        status="ok" if redis_status == "ok" else "degraded",
        database="ok",
        redis=redis_status,
        active_workers=[
            WorkerItem(
                instance_id=w.instance_id,
                hostname=w.hostname,
                status=w.status,
                last_heartbeat_at=w.last_heartbeat_at,
            )
            for w in workers
        ],
    )


@app.get("/api/harbourline/campaigns", response_model=list[CampaignItem])
def list_campaigns(user: CompanyUser, db: DbSession) -> list[CampaignItem]:
    rows = db.scalars(
        select(CompanyCampaign)
        .where(CompanyCampaign.company_id == user.company_id)
        .order_by(CompanyCampaign.created_at.desc())
    ).all()
    return [
        CampaignItem(
            id=row.id,
            company_id=row.company_id,
            title=row.title,
            market=row.market,
            budget_hkd=row.budget_hkd,
            status=row.status,
            created_at=row.created_at,
        )
        for row in rows
    ]


@app.post(
    "/api/harbourline/campaigns",
    response_model=CampaignItem,
    status_code=status.HTTP_201_CREATED,
)
def create_campaign(
    payload: CampaignCreateRequest,
    user: CompanyUser,
    db: DbSession,
) -> CampaignItem:
    if not user.company_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Company scope required")
    row = CompanyCampaign(
        company_id=user.company_id,
        title=payload.title,
        market=payload.market,
        budget_hkd=payload.budget_hkd,
        status="draft",
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return CampaignItem(
        id=row.id,
        company_id=row.company_id,
        title=row.title,
        market=row.market,
        budget_hkd=row.budget_hkd,
        status=row.status,
        created_at=row.created_at,
    )


@app.get("/api/harbourline/campaigns/{company_id}/{campaign_id}", response_model=CampaignItem)
def get_campaign(
    company_id: str,
    campaign_id: str,
    user: CompanyUser,
    db: DbSession,
) -> CampaignItem:
    if company_id != user.company_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cross-company access denied",
        )
    row = db.get(CompanyCampaign, (company_id, campaign_id))
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Campaign not found")
    return CampaignItem(
        id=row.id,
        company_id=row.company_id,
        title=row.title,
        market=row.market,
        budget_hkd=row.budget_hkd,
        status=row.status,
        created_at=row.created_at,
    )


class CopilotMessage(BaseModel):
    role: str = Field(pattern="^(user|assistant)$")
    content: str = Field(min_length=1, max_length=2000)


class CopilotChatRequest(BaseModel):
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]
    history: list[CopilotMessage] = Field(default_factory=list, max_length=12)


class _InternalAsgiTransport(httpx.BaseTransport):
    def __init__(self, target_app: FastAPI, test_client_cls: Any) -> None:
        self._client = test_client_cls(target_app)

    def handle_request(self, request: httpx.Request) -> httpx.Response:
        path = request.url.raw_path.decode("ascii")
        res = self._client.request(
            request.method,
            path,
            headers=dict(request.headers),
            content=request.content,
        )
        return httpx.Response(
            status_code=res.status_code,
            headers=dict(res.headers),
            content=res.content,
            request=request,
        )

    def close(self) -> None:
        self._client.close()


@app.get("/api/copilot/tools")
def copilot_tools(user: CurrentUser) -> dict[str, Any]:
    cfg = resolve_llm_config()
    return {
        "configured": cfg["configured"],
        "provider": cfg["provider"],
        "model": cfg["model"],
        "auto_detected": cfg["auto_detected"],
        "tools": list_tools_for_user(user),
    }


@app.post("/api/copilot/chat")
def copilot_chat(
    payload: CopilotChatRequest,
    request: Request,
    user: CurrentUser,
    authorization: AuthHeader = None,
) -> dict[str, Any]:
    from mcp_server.server import ScopedPlatformClient

    raw_token = extract_token(request, authorization) or ""
    is_testclient = (request.url.hostname or "") == "testserver"
    transport = None
    if is_testclient:
        from fastapi.testclient import TestClient

        transport = _InternalAsgiTransport(app, TestClient)
        base_url = "http://internal-mcp"
    else:
        derived_base = str(request.base_url).rstrip("/") if request.base_url else ""
        base_url = derived_base or "http://127.0.0.1:8000"
    try:
        scoped = ScopedPlatformClient(
            base_url=base_url,
            token=raw_token,
            transport=transport,
        )
        return run_copilot_turn(
            message=payload.message,
            history=[m.model_dump() for m in payload.history],
            user=user,
            scoped_client=scoped,
        )
    finally:
        if transport is not None:
            transport.close()


app.include_router(build_core_router(require_core_user))
app.include_router(build_slice3_router(require_core_user))
app.include_router(build_harbourline_router(require_company_user))
