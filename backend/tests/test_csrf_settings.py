import shutil
import subprocess
from pathlib import Path
from secrets import token_hex
from tempfile import TemporaryDirectory

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.config import Settings
from app.main import create_app

ROOT = Path(__file__).resolve().parents[2]
CSRF_ENV = "ANCHORKB_CSRF_SECRET"


@pytest.mark.parametrize("value", [None, ""], ids=["absent", "empty"])
def test_unconfigured_csrf_environment(monkeypatch, value):
    monkeypatch.delenv(CSRF_ENV, raising=False)
    if value is not None:
        monkeypatch.setenv(CSRF_ENV, value)

    settings = Settings(_env_file=None, db_runtime_password=token_hex(32))

    assert settings.csrf_secret is None


def test_valid_csrf_environment(monkeypatch):
    key = token_hex(32)
    monkeypatch.setenv(CSRF_ENV, key)

    settings = Settings(_env_file=None, db_runtime_password=token_hex(32))

    assert settings.csrf_secret is not None
    assert settings.csrf_secret.get_secret_value() == key


@pytest.mark.parametrize(
    ("value", "expected_type"),
    [("invalid", "too_short"), ("z" * 64, "value_error"), (" " * 64, "value_error")],
    ids=["short", "non-hex", "whitespace-only"],
)
def test_invalid_csrf_environment(monkeypatch, value, expected_type):
    monkeypatch.setenv(CSRF_ENV, value)

    with pytest.raises(ValidationError) as error:
        Settings(_env_file=None, db_runtime_password=token_hex(32))

    [detail] = error.value.errors(include_input=False)
    assert detail["type"] == expected_type
    if expected_type == "value_error":
        assert "CSRF secret must be a 32-byte hexadecimal value" in detail["msg"]


def test_generated_dotenv_keeps_health_available_and_auth_disabled(monkeypatch):
    monkeypatch.delenv(CSRF_ENV, raising=False)
    monkeypatch.delenv("ANCHORKB_API_ENVIRONMENT", raising=False)
    monkeypatch.delenv("ANCHORKB_DB_RUNTIME_PASSWORD", raising=False)
    script_path = Path("scripts/db/New-DatabaseEnv.ps1")
    with TemporaryDirectory() as directory:
        root = Path(directory)
        generator = root / script_path
        generator.parent.mkdir(parents=True)
        shutil.copyfile(ROOT / script_path, generator)
        shutil.copyfile(ROOT / ".env.example", root / ".env.example")
        subprocess.run(
            ["pwsh", "-NoProfile", "-NonInteractive", "-File", str(generator)],
            check=True,
            capture_output=True,
            timeout=30,
        )
        dotenv = root / ".env"
        assert any(
            line == f"{CSRF_ENV}="
            for line in dotenv.read_text(encoding="utf-8").splitlines()
        )
        settings = Settings(_env_file=dotenv)
    assert settings.csrf_secret is None
    with TestClient(create_app(settings)) as client:
        assert client.get("/api/v1/health/live").status_code == 200
        response = client.get("/api/v1/auth/me")

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "SERVICE_UNAVAILABLE"
