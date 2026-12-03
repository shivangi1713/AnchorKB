import socket

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.config import Settings
from app.main import create_app


def test_unreachable_postgres_uses_real_driver():
    with socket.socket() as unavailable:
        unavailable.bind(("127.0.0.1", 0))
        settings = Settings(
            _env_file=None,
            db_host="127.0.0.1",
            db_port=unavailable.getsockname()[1],
            db_runtime_password="test-only",
        )
        with TestClient(create_app(settings)) as client:
            response = client.get("/api/v1/health/ready")
            assert response.status_code == 503
            assert response.json() == {"status": "unavailable"}
            assert client.get("/api/v1/health/live").json() == {"status": "ok"}


@pytest.mark.live_db
def test_local_postgres_is_ready_as_restricted_runtime_role():
    settings = Settings()
    app = create_app(settings)
    with TestClient(app) as client:
        response = client.get("/api/v1/health/ready")
        assert response.status_code == 200
        assert response.json() == {"status": "ok"}
        with app.state.engine.connect() as connection:
            user, elevated, schema_create = connection.execute(
                text(
                    "SELECT current_user, "
                    "rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls, "
                    "has_schema_privilege('public', 'CREATE') "
                    "FROM pg_catalog.pg_roles WHERE rolname = current_user"
                )
            ).one()
        assert user == settings.db_runtime_user
        assert not elevated
        assert not schema_create
