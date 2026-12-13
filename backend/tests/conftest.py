from collections.abc import Generator

import pytest
from sqlalchemy import event
from sqlalchemy.engine import Engine

import app.security as security


@event.listens_for(Engine, "connect")
def _fast_sqlite_for_tests(dbapi_conn, _connection_record) -> None:
    if type(dbapi_conn).__module__.startswith("sqlite3"):
        cursor = dbapi_conn.cursor()
        cursor.execute("PRAGMA synchronous=OFF")
        cursor.execute("PRAGMA temp_store=MEMORY")
        cursor.close()


@pytest.fixture(scope="session", autouse=True)
def _fast_test_password_hashing() -> Generator[None, None, None]:
    orig = security.PBKDF2_ITERATIONS
    security.PBKDF2_ITERATIONS = 1_000
    try:
        yield
    finally:
        security.PBKDF2_ITERATIONS = orig
