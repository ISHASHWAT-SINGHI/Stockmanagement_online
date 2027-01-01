import asyncio
import os
import time
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import event, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import DisconnectionError
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.orm import declarative_base, sessionmaker
from sqlalchemy.pool import NullPool

BACKEND_DIR = Path(__file__).resolve().parent
# Credentials live in the git-ignored <repo>/secrets/backend.env (template: secrets.example/).
# backend/.env is still read as a fallback; neither overrides variables already set (e.g. on Render).
ENV_FILES = (BACKEND_DIR.parent / "secrets" / "backend.env", BACKEND_DIR / ".env")
for env_file in ENV_FILES:
    load_dotenv(env_file)

DB_CONNECT_RETRIES = int(os.getenv("DB_CONNECT_RETRIES", "3"))
DB_CONNECT_RETRY_DELAY_SECONDS = float(os.getenv("DB_CONNECT_RETRY_DELAY_SECONDS", "2"))

# The database is a long network round trip away, so connections are kept open and reused.
# Supabase's session pooler allows 15 clients on small plans; stay well below that.
DB_POOL_SIZE = int(os.getenv("DB_POOL_SIZE", "5"))
DB_MAX_OVERFLOW = int(os.getenv("DB_MAX_OVERFLOW", "5"))
DB_IDLE_CHECK_SECONDS = float(os.getenv("DB_IDLE_CHECK_SECONDS", "30"))
TRANSACTION_POOLER_PORT = 6543


def normalize_database_url(database_url: str) -> str:
    if not database_url:
        raise RuntimeError(
            "DATABASE_URL is not set. Add the exact Supabase connection string from the dashboard."
        )

    database_url = database_url.strip()
    if database_url.startswith("postgres://"):
        database_url = "postgresql://" + database_url[len("postgres://"):]

    if "postgresql" in database_url and "asyncpg" not in database_url:
        parts = database_url.split("://", 1)
        database_url = "postgresql+asyncpg://" + parts[1]

    parsed = make_url(database_url)
    if parsed.drivername == "postgresql+asyncpg" and parsed.port == TRANSACTION_POOLER_PORT:
        query = dict(parsed.query)
        query.setdefault("prepared_statement_cache_size", "0")
        database_url = parsed.set(query=query).render_as_string(hide_password=False)

    return database_url


def mask_database_url(database_url: str) -> str:
    return make_url(database_url).render_as_string(hide_password=True)


def derive_supabase_direct_url(database_url: str) -> str | None:
    parsed = make_url(database_url)
    host = parsed.host or ""
    username = parsed.username or ""

    if not host.endswith(".pooler.supabase.com") or not username.startswith("postgres."):
        return None

    project_ref = username.split(".", 1)[1]
    direct_url = parsed.set(
        username="postgres",
        host=f"db.{project_ref}.supabase.co",
        port=5432,
        query={k: v for k, v in parsed.query.items() if k != "prepared_statement_cache_size"},
    )
    return direct_url.render_as_string(hide_password=False)


def get_candidate_database_urls() -> list[str]:
    primary_url = normalize_database_url(os.getenv("DATABASE_URL", ""))
    # The configured URL goes first: the derived direct host is IPv6-only on most
    # Supabase plans, and waiting for it to fail made every startup slow.
    candidates = [primary_url]

    fallback_url = os.getenv("DATABASE_FALLBACK_URL")
    if fallback_url:
        candidates.append(normalize_database_url(fallback_url))

    derived_direct_url = derive_supabase_direct_url(primary_url)
    if derived_direct_url:
        candidates.append(normalize_database_url(derived_direct_url))

    deduped_candidates = []
    for candidate in candidates:
        if candidate not in deduped_candidates:
            deduped_candidates.append(candidate)
    return deduped_candidates


def get_engine_args(database_url: str) -> dict:
    parsed = make_url(database_url)
    if parsed.drivername.startswith("postgresql"):
        connect_args = {
            "timeout": 15,
            "command_timeout": 30,
            "server_settings": {"application_name": "stockpro-api"},
        }
        engine_args = {
            "connect_args": connect_args,
            "pool_recycle": 1800,
        }

        if parsed.drivername == "postgresql+asyncpg":
            connect_args["ssl"] = "require"
            connect_args["statement_cache_size"] = 0

        # Only the transaction pooler is unsafe to hold connections on.
        if (parsed.host or "").endswith(".pooler.supabase.com") and parsed.port == TRANSACTION_POOLER_PORT:
            engine_args.update(
                {
                    "poolclass": NullPool,
                }
            )
        else:
            engine_args.update(
                {
                    "pool_size": DB_POOL_SIZE,
                    "max_overflow": DB_MAX_OVERFLOW,
                    "pool_timeout": 15,
                }
            )

        return engine_args
    raise RuntimeError("This application is configured for online PostgreSQL only.")


def check_idle_connections(async_engine) -> None:
    """Ping a pooled connection only if it has been idle for a while.

    pool_pre_ping does this on every request, which costs several round trips each time.
    """
    sync_engine = async_engine.sync_engine

    @event.listens_for(sync_engine, "checkin")
    def remember_checkin(_dbapi_connection, connection_record):
        connection_record.info["idle_since"] = time.monotonic()

    @event.listens_for(sync_engine, "checkout")
    def ping_if_idle(dbapi_connection, connection_record, _connection_proxy):
        # The driver notices when the server hangs up, so this needs no round trip.
        if dbapi_connection.driver_connection.is_closed():
            raise DisconnectionError()
        idle_since = connection_record.info.get("idle_since")
        if idle_since is None or time.monotonic() - idle_since < DB_IDLE_CHECK_SECONDS:
            return
        try:
            cursor = dbapi_connection.cursor()
            cursor.execute("SELECT 1")
            cursor.close()
            dbapi_connection.rollback()
        except Exception as exc:
            # Tells the pool to drop this connection and retry with a fresh one.
            raise DisconnectionError() from exc


def build_engine(database_url: str):
    database_url = normalize_database_url(database_url)
    async_engine = create_async_engine(database_url, **get_engine_args(database_url))
    check_idle_connections(async_engine)
    return async_engine


DATABASE_URL = normalize_database_url(os.getenv("DATABASE_URL", ""))
ACTIVE_DATABASE_URL = DATABASE_URL
engine = build_engine(DATABASE_URL)

SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
)

Base = declarative_base()


async def configure_database(database_url: str) -> None:
    global ACTIVE_DATABASE_URL, engine
    database_url = normalize_database_url(database_url)
    if database_url == ACTIVE_DATABASE_URL:
        return
    await engine.dispose()
    engine = build_engine(database_url)
    SessionLocal.configure(bind=engine)
    ACTIVE_DATABASE_URL = database_url


async def verify_database_connection() -> str:
    errors = []

    for candidate_url in get_candidate_database_urls():
        await configure_database(candidate_url)
        for attempt in range(1, DB_CONNECT_RETRIES + 1):
            try:
                async with engine.connect() as connection:
                    await connection.execute(text("SELECT 1"))
                return candidate_url
            except Exception as exc:
                if attempt == DB_CONNECT_RETRIES:
                    errors.append(f"{mask_database_url(candidate_url)} -> {exc}")
                if attempt < DB_CONNECT_RETRIES:
                    await asyncio.sleep(DB_CONNECT_RETRY_DELAY_SECONDS)

    raise RuntimeError(
        "Could not connect to the configured online database. "
        f"Failures: {'; '.join(errors)}"
    )


async def check_database_health() -> None:
    async with engine.connect() as connection:
        await connection.execute(text("SELECT 1"))

async def get_db():
    async with SessionLocal() as db:
        try:
            yield db
        finally:
            await db.close()

