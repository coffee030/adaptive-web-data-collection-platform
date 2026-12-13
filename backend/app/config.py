from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "sqlite:///./dev.db"
    redis_url: str = "redis://localhost:6379/0"
    capture_dir: str = "./captures"
    session_ttl_hours: int = 24
    session_cookie_name: str = "platform_session"
    seed_demo_data: bool = True
    cors_origins: str = "http://localhost:5173,http://localhost:3000"
    llm_provider: str = "gemini"
    llm_api_key: str = ""
    llm_model: str = "gemini-2.5-flash"
    llm_base_url: str = "https://api.openai.com/v1"
    youtube_api_key: str = ""
    webhook_signing_secret: str = "harbourline-core-v7-webhook-secret"


settings = Settings()
