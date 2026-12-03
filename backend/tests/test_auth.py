import logging
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from hashlib import sha256
from pathlib import Path
from secrets import token_hex, token_urlsafe
from uuid import UUID

import pytest
from alembic import command
from alembic.config import Config
from argon2 import PasswordHasher
from fastapi.testclient import TestClient
from migration_database import disposable_database
from pydantic import SecretStr, ValidationError
from sqlalchemy import delete, insert, select, update

from app.auth.security import PASSWORD_HASHER, SESSION_COOKIE, AuthRateLimiter
from app.config import MigrationSettings, Settings
from app.database import create_runtime_engine
from app.main import create_app
from app.models import Session, User

pytestmark = pytest.mark.migration_db
ORIGIN = "http://localhost:5173"
REGISTER = "/api/v1/auth/register"
LOGIN = "/api/v1/auth/login"
ME = "/api/v1/auth/me"
LOGOUT = "/api/v1/auth/logout"


@pytest.fixture(scope="module")
def database_name():
    with disposable_database() as name:
        config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
        config.attributes["migration_settings"] = MigrationSettings(db_name=name)
        command.upgrade(config, "head")
        yield name


@pytest.fixture
def settings(database_name):
    return Settings(
        db_name=database_name, csrf_secret=token_hex(32), public_origin=ORIGIN
    )


@pytest.fixture
def client(settings):
    with TestClient(
        create_app(settings), base_url=ORIGIN, headers={"Origin": ORIGIN}
    ) as client:
        yield client


@pytest.fixture
def engine(settings):
    engine = create_runtime_engine(settings)
    try:
        yield engine
    finally:
        engine.dispose()


@pytest.fixture
def account():
    return {
        "email": f"{token_hex(8)}@northstar.example",
        "password": "Synthetic-" + token_hex(10),
    }


def assert_error(response, status, code):
    assert response.status_code == status
    data = response.json()
    assert data["error"]["code"] == code
    assert (
        UUID(data["request_id"])
        and data["request_id"] == response.headers["x-request-id"]
    )
    assert response.headers["cache-control"] == "no-store"


def register_and_login(client, account):
    assert client.post(REGISTER, json=account).status_code == 201
    response = client.post(LOGIN, json=account)
    assert response.status_code == 200
    return response


def test_registration_normalizes_and_stores_argon2id(client, engine, account):
    response = client.post(
        REGISTER, json=account | {"email": f" {account['email'].upper()} "}
    )
    assert response.status_code == 201
    assert "set-cookie" not in response.headers
    data = response.json()["data"]
    assert set(data) == {"id", "email", "created_at"}
    assert data["email"] == account["email"]
    assert UUID(data["id"])
    with engine.connect() as conn:
        stored = conn.scalar(
            select(User.password_hash).where(User.email == account["email"])
        )
        assert not conn.scalar(
            select(Session.token_hash).where(Session.user_id == UUID(data["id"]))
        )
    assert stored.startswith("$argon2id$")
    assert stored != account["password"] and PASSWORD_HASHER.verify(
        stored, account["password"]
    )
    assert_error(client.post(REGISTER, json=account), 409, "CONFLICT")


@pytest.mark.parametrize(
    "body",
    [
        {"email": "invalid", "password": "a" * 12},
        {"email": "synthetic@northstar.example", "password": "a" * 11},
        {"email": "synthetic@northstar.example", "password": "a" * 129},
        {"email": 42, "password": "a" * 12},
        {"email": "synthetic@northstar.example"},
        {
            "email": "synthetic@northstar.example",
            "password": "a" * 12,
            "is_admin": True,
        },
    ],
)
def test_invalid_registration(client, body):
    assert_error(client.post(REGISTER, json=body), 422, "VALIDATION_ERROR")


@pytest.mark.parametrize("length", [12, 128])
def test_password_boundaries(client, account, length):
    assert (
        client.post(REGISTER, json=account | {"password": "å" * length}).status_code
        == 201
    )


def test_concurrent_registration_has_one_success(client, engine, account):
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(
            pool.map(
                lambda _: client.post(REGISTER, json=account).status_code, range(2)
            )
        )
    assert sorted(results) == [201, 409]
    with engine.connect() as conn:
        assert (
            len(
                conn.scalars(
                    select(User.id).where(User.email == account["email"])
                ).all()
            )
            == 1
        )


def test_login_invalidation_and_secret_storage(
    client, engine, account, settings, caplog
):
    with caplog.at_level(logging.DEBUG):
        login = register_and_login(client, account)
        token = login.cookies[SESSION_COOKIE]
        csrf = login.json()["data"]["csrf_token"]
        assert set(login.json()["data"]) == {"user", "csrf_token"}
        assert token not in login.text and account["password"] not in login.text
        assert "HttpOnly" in login.headers["set-cookie"]
        assert "SameSite=lax" in login.headers["set-cookie"]
        assert "Path=/" in login.headers["set-cookie"]
        assert "Domain=" not in login.headers["set-cookie"]
        assert "Secure" not in login.headers["set-cookie"]
        with engine.connect() as conn:
            row = conn.execute(
                select(Session.__table__).where(
                    Session.user_id == UUID(login.json()["data"]["user"]["id"])
                )
            ).one()
        assert row.token_hash == sha256(token.encode()).hexdigest()
        assert row.csrf_hash == sha256(csrf.encode()).hexdigest()
        assert (
            timedelta(hours=23, minutes=59)
            < row.expires_at - datetime.now(UTC)
            <= timedelta(hours=24)
        )
        assert client.get(ME).json()["data"] == login.json()["data"]

        second = client.post(LOGIN, json=account)
        assert second.status_code == 200
        assert second.cookies[SESSION_COOKIE] != token
        assert second.json()["data"]["csrf_token"] != csrf
        assert_error(
            client.get(ME, headers={"Cookie": f"{SESSION_COOKIE}={token}"}),
            401,
            "UNAUTHORIZED",
        )
        assert_error(
            client.post(LOGOUT, headers={"X-CSRF-Token": csrf}), 403, "FORBIDDEN"
        )
        fresh_token = second.cookies[SESSION_COOKIE]
        logout = client.post(
            LOGOUT, headers={"X-CSRF-Token": second.json()["data"]["csrf_token"]}
        )
        assert logout.status_code == 204 and not logout.content
        assert "Max-Age=0" in logout.headers["set-cookie"]
        assert_error(
            client.get(ME, headers={"Cookie": f"{SESSION_COOKIE}={fresh_token}"}),
            401,
            "UNAUTHORIZED",
        )
        with engine.connect() as conn:
            assert not conn.scalar(
                select(Session.token_hash).where(Session.user_id == row.user_id)
            )

    for secret in (
        account["password"],
        token,
        fresh_token,
        csrf,
        settings.csrf_secret.get_secret_value(),
    ):
        assert secret not in caplog.text


def test_wrong_and_unknown_user_login_are_generic(client, account):
    client.post(REGISTER, json=account)
    wrong = client.post(
        LOGIN, json=account | {"password": "another synthetic password"}
    )
    absent = client.post(
        LOGIN, json=account | {"email": "nonexistent@northstar.example"}
    )
    for response in (wrong, absent):
        assert_error(response, 401, "UNAUTHORIZED")
        assert "set-cookie" not in response.headers
    assert wrong.json()["error"] == absent.json()["error"]


@pytest.mark.parametrize("credential", [None, "invalid-token", token_urlsafe(32)])
def test_protected_routes_reject_missing_or_invalid_credentials(client, credential):
    headers = {"Cookie": f"{SESSION_COOKIE}={credential}"} if credential else {}
    assert_error(client.get(ME, headers=headers), 401, "UNAUTHORIZED")
    assert_error(client.post(LOGOUT, headers=headers), 401, "UNAUTHORIZED")


def test_expired_and_revoked_sessions(client, engine, account):
    login = register_and_login(client, account)
    digest = sha256(login.cookies[SESSION_COOKIE].encode()).hexdigest()
    with engine.begin() as conn:
        conn.execute(
            update(Session)
            .where(Session.token_hash == digest)
            .values(expires_at=datetime.now(UTC))
        )
    assert_error(client.get(ME), 401, "UNAUTHORIZED")
    second = client.post(LOGIN, json=account)
    assert second.status_code == 200
    with engine.begin() as conn:
        conn.execute(
            delete(Session).where(
                Session.token_hash
                == sha256(second.cookies[SESSION_COOKIE].encode()).hexdigest()
            )
        )
    assert_error(client.get(ME), 401, "UNAUTHORIZED")


def test_csrf_and_origin(client, account):
    for path in (REGISTER, LOGIN):
        assert_error(
            client.post(
                path, json=account, headers={"Origin": "https://elsewhere.example"}
            ),
            403,
            "FORBIDDEN",
        )
    client.headers.pop("origin")
    assert_error(client.post(REGISTER, json=account), 403, "FORBIDDEN")
    client.headers["Origin"] = ORIGIN
    login = register_and_login(client, account)
    csrf = login.json()["data"]["csrf_token"]
    assert_error(client.post(LOGOUT), 403, "FORBIDDEN")
    assert_error(
        client.post(LOGOUT, headers={"X-CSRF-Token": "0" * 64}), 403, "FORBIDDEN"
    )
    assert_error(
        client.post(
            LOGOUT,
            headers={"X-CSRF-Token": csrf, "Origin": "https://elsewhere.example"},
        ),
        403,
        "FORBIDDEN",
    )
    assert client.get(ME).status_code == 200


def test_public_rate_limit_shared_between_routes_and_ignores_spoofed_forwarding(
    client, account
):
    for number in range(5):
        assert_error(
            client.post(
                LOGIN, json=account, headers={"X-Forwarded-For": f"192.0.2.{number}"}
            ),
            401,
            "UNAUTHORIZED",
        )
    response = client.post(
        REGISTER, json=account, headers={"X-Forwarded-For": "192.0.2.99"}
    )
    assert_error(response, 429, "TOO_MANY_REQUESTS")
    assert 1 <= int(response.headers["retry-after"]) <= 60


def test_rate_limit_refill_and_concurrency(monkeypatch):
    from app.auth import security

    now = [100.0]
    monkeypatch.setattr(security, "monotonic", lambda: now[0])
    limiter = AuthRateLimiter()

    def check(_):
        from fastapi import HTTPException

        try:
            limiter.check("public", "one", 5)
        except HTTPException as error:
            return error.status_code
        return 200

    with ThreadPoolExecutor(max_workers=8) as pool:
        assert sorted(pool.map(check, range(8))) == [200] * 5 + [429] * 3
    limiter.check("public", "other", 5)
    now[0] += 60
    assert check(None) == 200


def test_authenticated_rate_limit_is_per_user_across_sessions(client, account):
    login = register_and_login(client, account)
    cookie = f"{SESSION_COOKIE}={login.cookies[SESSION_COOKIE]}"
    assert client.post(LOGIN, json=account, headers={"Cookie": ""}).status_code == 200
    for index in range(60):
        headers = {"Cookie": cookie} if index % 2 == 0 else {}
        assert client.get(ME, headers=headers).status_code == 200
    assert_error(client.get(ME), 429, "TOO_MANY_REQUESTS")
    assert_error(client.get(ME, headers={"Cookie": cookie}), 429, "TOO_MANY_REQUESTS")


def test_session_survives_app_restart_with_same_key(settings, client, account):
    login = register_and_login(client, account)
    header = {"Cookie": f"{SESSION_COOKIE}={login.cookies[SESSION_COOKIE]}"}
    with TestClient(create_app(settings)) as restarted:
        assert restarted.get(ME, headers=header).json()["data"] == login.json()["data"]
    rotated = settings.model_copy(update={"csrf_secret": SecretStr(token_hex(32))})
    with TestClient(create_app(rotated)) as restarted:
        assert_error(restarted.get(ME, headers=header), 401, "UNAUTHORIZED")


def test_production_cookie_and_registration_policy(settings, client, account):
    assert client.post(REGISTER, json=account).status_code == 201
    origin = "https://anchorkb.example"
    secure = settings.model_copy(
        update={"api_environment": "production", "public_origin": origin}
    )
    with TestClient(
        create_app(secure), base_url=origin, headers={"Origin": origin}
    ) as production:
        assert_error(production.post(REGISTER, json=account), 403, "FORBIDDEN")
        login = production.post(LOGIN, json=account)
        assert login.status_code == 200
        assert "Secure" in login.headers["set-cookie"]
        assert production.get(ME).status_code == 200
        logout = production.post(
            LOGOUT, headers={"X-CSRF-Token": login.json()["data"]["csrf_token"]}
        )
        assert logout.status_code == 204 and "Secure" in logout.headers["set-cookie"]
    with pytest.raises(ValidationError):
        Settings(
            _env_file=None,
            api_environment="production",
            db_runtime_password="test",
            csrf_secret=token_hex(32),
        )


def test_missing_csrf_configuration_fails_closed(settings, account):
    with TestClient(
        create_app(settings.model_copy(update={"csrf_secret": None})),
        headers={"Origin": ORIGIN},
    ) as client:
        assert_error(client.post(REGISTER, json=account), 503, "SERVICE_UNAVAILABLE")
        assert client.get("/api/v1/health/live").status_code == 200


def test_unexpected_error_omits_auth_inputs(client, account, caplog, monkeypatch):
    secret = account["password"]

    def fail(_):
        raise RuntimeError(secret)

    monkeypatch.setattr(client.app.state.auth.passwords, "hash", fail)
    response = client.post(REGISTER, json=account)
    assert_error(response, 500, "INTERNAL_SERVER_ERROR")
    assert secret not in response.text + caplog.text


def test_login_upgrades_old_hash_and_daily_prune(client, engine, account):
    old = PasswordHasher(memory_cost=19456, time_cost=2, parallelism=1)

    with engine.begin() as conn:
        owner = conn.scalar(
            insert(User)
            .values(email=account["email"], password_hash=old.hash(account["password"]))
            .returning(User.id)
        )
        conn.execute(
            insert(Session).values(
                token_hash="0" * 64,
                csrf_hash="1" * 64,
                user_id=owner,
                expires_at=datetime.now(UTC) - timedelta(days=1),
            )
        )
    assert client.post(LOGIN, json=account).status_code == 200
    with engine.connect() as conn:
        hashed = conn.scalar(select(User.password_hash).where(User.id == owner))
        assert PASSWORD_HASHER.verify(hashed, account["password"])
        assert not PASSWORD_HASHER.check_needs_rehash(hashed)
        assert not conn.scalar(
            select(Session.token_hash).where(Session.token_hash == "0" * 64)
        )
