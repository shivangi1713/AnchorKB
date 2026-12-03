from sqlalchemy import URL, Engine, create_engine, text

from .config import Settings


def create_runtime_engine(settings: Settings) -> Engine:
    url = URL.create(
        "postgresql+psycopg",
        username=settings.db_runtime_user,
        password=settings.db_runtime_password.get_secret_value(),
        host=settings.db_host,
        port=settings.db_port,
        database=settings.db_name,
    )
    return create_engine(
        url,
        pool_size=5,
        max_overflow=2,
        pool_timeout=2,
        pool_pre_ping=True,
        hide_parameters=True,
        connect_args={"connect_timeout": 2, "options": "-c statement_timeout=2000"},
    )


def database_ready(engine: Engine) -> bool:
    with engine.connect() as connection:
        return connection.execute(
            text(
                "SELECT EXISTS (SELECT FROM pg_catalog.pg_extension WHERE extname = 'vector')"
            )
        ).scalar_one()
