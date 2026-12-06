from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class DatabaseSettings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="ANCHORKB_",
        env_file=Path(__file__).resolve().parents[2] / ".env",
        env_file_encoding="utf-8-sig",
        extra="ignore",
        hide_input_in_errors=True,
    )

    db_host: str = "127.0.0.1"
    db_port: int = Field(default=5432, ge=1, le=65535)
    db_name: str = Field(default="anchorkb", min_length=1)
    db_runtime_user: str = Field(default="anchorkb_runtime", min_length=1)


class Settings(DatabaseSettings):
    api_environment: Literal["development", "production"] = "development"
    db_runtime_password: SecretStr = Field(min_length=1)
    csrf_secret: SecretStr | None = Field(default=None, min_length=64, max_length=64)
    public_origin: str = "http://localhost:5173"
    registration_enabled: bool | None = None

    @field_validator("csrf_secret", mode="before")
    @classmethod
    def empty_csrf_secret_is_unset(cls, value: object) -> object:
        return None if value == "" else value

    @model_validator(mode="after")
    def validate_auth_settings(self) -> "Settings":
        if self.csrf_secret is None:
            return self

        key = self.csrf_secret.get_secret_value()
        if any(character not in "0123456789abcdefABCDEF" for character in key):
            raise ValueError("CSRF secret must be a 32-byte hexadecimal value")
        if key.lower() == self.db_runtime_password.get_secret_value().lower():
            raise ValueError("CSRF secret must be independent of the database password")

        origin = urlsplit(self.public_origin)
        canonical = f"{origin.scheme}://{origin.netloc}"
        valid_port = origin.port is None or origin.port > 0
        local_http = (
            self.api_environment == "development"
            and origin.scheme == "http"
            and origin.hostname in {"localhost", "127.0.0.1", "::1"}
        )
        if (
            self.public_origin != canonical
            or not valid_port
            or origin.hostname is None
            or origin.username is not None
            or origin.password is not None
            or not (origin.scheme == "https" or local_http)
        ):
            raise ValueError(
                "Public origin must be HTTPS or loopback HTTP in development"
            )
        return self


class MigrationSettings(DatabaseSettings):
    db_migration_user: str = Field(default="anchorkb_migrator", min_length=1)
    db_migration_password: SecretStr = Field(min_length=1)
