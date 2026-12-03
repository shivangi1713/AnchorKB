from uuid import UUID

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

from app import main
from app.config import Settings


@pytest.fixture
def app():
    return main.create_app(
        Settings(
            _env_file=None,
            api_environment="development",
            db_runtime_password="test-only",
        )
    )


@pytest.fixture
def client(app):
    with TestClient(app) as client:
        yield client


def test_liveness_ignores_database(client, monkeypatch):
    def unexpected_probe(engine):
        pytest.fail("Liveness checked the database")

    monkeypatch.setattr(main, "database_ready", unexpected_probe)
    response = client.get("/api/v1/health/live")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    assert response.headers["cache-control"] == "no-store"
    UUID(response.headers["x-request-id"])


@pytest.mark.parametrize(
    "ready, status, body", [(True, 200, "ok"), (False, 503, "unavailable")]
)
def test_readiness_tracks_extension(client, monkeypatch, ready, status, body):
    monkeypatch.setattr(main, "database_ready", lambda engine: ready)
    response = client.get("/api/v1/health/ready")
    assert response.status_code == status
    assert response.json() == {"status": body}
    assert response.headers["cache-control"] == "no-store"


def test_readiness_hides_database_error(client, monkeypatch, caplog):
    def failed_probe(engine):
        raise OperationalError(
            "sensitive-statement", {}, RuntimeError("sensitive-driver-error")
        )

    monkeypatch.setattr(main, "database_ready", failed_probe)
    response = client.get("/api/v1/health/ready")
    assert response.status_code == 503
    assert response.json() == {"status": "unavailable"}
    assert f"request_id={response.headers['x-request-id']}" in caplog.text
    assert "readiness_database_unavailable" in caplog.text
    assert "sensitive-" not in caplog.text + response.text


def test_cors_uses_blueprint_origin(client):
    for origin, expected in [
        ("http://localhost:5173", "http://localhost:5173"),
        ("http://127.0.0.1:5173", None),
        ("https://example.com", None),
    ]:
        response = client.get("/api/v1/health/live", headers={"Origin": origin})
        assert response.headers.get("access-control-allow-origin") == expected
        assert "access-control-allow-credentials" not in response.headers

    response = client.options(
        "/api/v1/health/live",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"


def test_production_disables_development_endpoints_and_cors():
    app = main.create_app(
        Settings(
            _env_file=None,
            api_environment="production",
            db_runtime_password="test-only",
        )
    )
    with TestClient(app) as client:
        for path in ["/docs", "/openapi.json"]:
            assert client.get(path).status_code == 404
        response = client.get(
            "/api/v1/health/live", headers={"Origin": "http://localhost:5173"}
        )
    assert "access-control-allow-origin" not in response.headers


def test_openapi_and_swagger_are_available_in_development(client):
    docs = client.get("/docs")
    assert docs.status_code == 200
    assert "SwaggerUIBundle" in docs.text
    schema = client.get("/openapi.json")
    assert schema.status_code == 200
    assert {"200", "503"} == set(
        schema.json()["paths"]["/api/v1/health/ready"]["get"]["responses"]
    )


def test_errors_follow_envelope_and_omit_input(app, caplog):
    @app.get("/validate")
    def validate(count: int):
        return count

    @app.get("/http-error")
    def rate_limited():
        raise HTTPException(429, "sensitive-detail", headers={"Retry-After": "10"})

    @app.get("/failure")
    def fail():
        raise RuntimeError("sensitive-exception")

    with TestClient(app) as client:
        for path, status, code in [
            ("/missing", 404, "NOT_FOUND"),
            ("/validate?count=sensitive-value", 422, "VALIDATION_ERROR"),
            ("/http-error", 429, "TOO_MANY_REQUESTS"),
            ("/failure", 500, "INTERNAL_SERVER_ERROR"),
        ]:
            response = client.get(path)
            assert response.status_code == status
            assert response.json()["error"]["code"] == code
            assert response.json()["request_id"] == response.headers["x-request-id"]
            assert "sensitive-" not in response.text
            if status == 422:
                assert response.json()["error"]["fields"] == [
                    {"field": "query.count", "message": "Invalid value."}
                ]
            if status == 429:
                assert response.headers["retry-after"] == "10"
    assert "request_failed" in caplog.text
    assert "sensitive-" not in caplog.text
