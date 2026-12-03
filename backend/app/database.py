from pydantic import SecretStr
from sqlalchemy import URL, Engine, create_engine, text
from sqlalchemy.pool import NullPool

from .config import DatabaseSettings, MigrationSettings, Settings


def database_url(settings: DatabaseSettings, username: str, password: SecretStr) -> URL:
    return URL.create(
        "postgresql+psycopg",
        username=username,
        password=password.get_secret_value(),
        host=settings.db_host,
        port=settings.db_port,
        database=settings.db_name,
    )


def create_runtime_engine(settings: Settings) -> Engine:
    return create_engine(
        database_url(settings, settings.db_runtime_user, settings.db_runtime_password),
        pool_size=5,
        max_overflow=2,
        pool_timeout=2,
        pool_pre_ping=True,
        hide_parameters=True,
        connect_args={"connect_timeout": 2, "options": "-c statement_timeout=2000"},
    )


def create_migration_engine(settings: MigrationSettings) -> Engine:
    return create_engine(
        database_url(
            settings, settings.db_migration_user, settings.db_migration_password
        ),
        poolclass=NullPool,
        hide_parameters=True,
        connect_args={
            "connect_timeout": 2,
            "options": "-c search_path=public -c lock_timeout=5000 -c statement_timeout=600000",
        },
    )


def database_ready(engine: Engine) -> bool:
    with engine.connect() as connection:
        return connection.execute(
            text(
                "SELECT EXISTS (SELECT FROM pg_catalog.pg_extension WHERE extname = 'vector')"
            )
        ).scalar_one()
