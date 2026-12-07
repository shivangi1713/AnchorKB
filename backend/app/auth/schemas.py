from datetime import datetime
from typing import Annotated
from uuid import UUID

from email_validator import EmailNotValidError, validate_email
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, SecretStr


def normalize_email(value: str) -> str:
    try:
        address = validate_email(value.strip(), check_deliverability=False)
    except EmailNotValidError:
        raise ValueError("Invalid email address") from None
    return address.normalized.lower()


AccountEmail = Annotated[
    str,
    Field(min_length=1, max_length=320, json_schema_extra={"format": "email"}),
    AfterValidator(normalize_email),
]


class Credentials(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, hide_input_in_errors=True)

    email: AccountEmail
    password: SecretStr = Field(min_length=12, max_length=128)


class UserPublic(BaseModel):
    id: UUID
    email: str
    created_at: datetime


class AuthResult(BaseModel):
    user: UserPublic
    csrf_token: str


class UserResponse(BaseModel):
    data: UserPublic
    request_id: UUID


class AuthResponse(BaseModel):
    data: AuthResult
    request_id: UUID
