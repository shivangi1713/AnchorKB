from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr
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


class MigrationSettings(DatabaseSettings):
    db_migration_user: str = Field(default="anchorkb_migrator", min_length=1)
    db_migration_password: SecretStr = Field(min_length=1)
