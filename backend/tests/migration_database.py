from collections.abc import Iterator
from contextlib import contextmanager
from uuid import uuid4

import psycopg
from psycopg import sql
from pydantic import Field, SecretStr

from app.config import MigrationSettings

DATABASE_MARKER = "AnchorKB disposable migration test database"


class TestDatabaseSettings(MigrationSettings):
    db_bootstrap_user: str = Field(default="anchorkb_bootstrap", min_length=1)
    db_bootstrap_password: SecretStr = Field(min_length=1)


@contextmanager
def disposable_database(*, mark_for_downgrade: bool = True) -> Iterator[str]:
    settings = TestDatabaseSettings()
    if settings.db_host != "127.0.0.1" or settings.db_port != 5432:
        raise RuntimeError(
            "Migration tests require AnchorKB PostgreSQL on 127.0.0.1:5432."
        )

    name = f"anchorkb_migration_test_{uuid4().hex}"
    database = sql.Identifier(name)
    migrator = sql.Identifier(settings.db_migration_user)
    runtime = sql.Identifier(settings.db_runtime_user)
    connection_args = {
        "host": settings.db_host,
        "port": settings.db_port,
        "user": settings.db_bootstrap_user,
        "password": settings.db_bootstrap_password.get_secret_value(),
        "connect_timeout": 2,
    }
    with psycopg.connect(
        dbname="postgres", autocommit=True, **connection_args
    ) as admin:
        admin.execute(sql.SQL("CREATE DATABASE {} TEMPLATE template0").format(database))
        try:
            if mark_for_downgrade:
                admin.execute(
                    sql.SQL("COMMENT ON DATABASE {} IS {}").format(
                        database, sql.Literal(DATABASE_MARKER)
                    )
                )
            admin.execute(
                sql.SQL("REVOKE ALL ON DATABASE {} FROM PUBLIC").format(database)
            )
            admin.execute(
                sql.SQL("GRANT CONNECT ON DATABASE {} TO {}, {}").format(
                    database, migrator, runtime
                )
            )
            with psycopg.connect(dbname=name, **connection_args) as bootstrap:
                bootstrap.execute("CREATE EXTENSION vector WITH SCHEMA public")
                bootstrap.execute("REVOKE ALL ON SCHEMA public FROM PUBLIC")
                bootstrap.execute(
                    sql.SQL("GRANT USAGE, CREATE ON SCHEMA public TO {}").format(
                        migrator
                    )
                )
                bootstrap.execute(
                    sql.SQL("GRANT USAGE ON SCHEMA public TO {}").format(runtime)
                )
                bootstrap.execute(
                    sql.SQL(
                        "ALTER DEFAULT PRIVILEGES FOR ROLE {} IN SCHEMA public "
                        "GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO {}"
                    ).format(migrator, runtime)
                )
                bootstrap.execute(
                    sql.SQL(
                        "ALTER DEFAULT PRIVILEGES FOR ROLE {} IN SCHEMA public "
                        "GRANT USAGE ON SEQUENCES TO {}"
                    ).format(migrator, runtime)
                )
            yield name
        finally:
            admin.execute(sql.SQL("DROP DATABASE {}").format(database))
