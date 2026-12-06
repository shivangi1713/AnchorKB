from http import HTTPStatus
from uuid import UUID

from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from starlette.exceptions import HTTPException


class InvalidField(BaseModel):
    field: str
    message: str


class ErrorDetail(BaseModel):
    code: str
    message: str
    fields: list[InvalidField] | None = None


class ErrorResponse(BaseModel):
    error: ErrorDetail
    request_id: UUID


def error_responses(*codes: int) -> dict:
    return {code: {"model": ErrorResponse} for code in codes}


def error_response(
    request: Request,
    status: int,
    code: str,
    message: str,
    *,
    fields: list[InvalidField] | None = None,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    error = {"code": code, "message": message}
    if fields is not None:
        error["fields"] = [field.model_dump() for field in fields]
    return JSONResponse(
        {"error": error, "request_id": request.state.request_id},
        status_code=status,
        headers=headers,
    )


async def http_error(request: Request, exc: HTTPException) -> JSONResponse:
    try:
        status = HTTPStatus(exc.status_code)
    except ValueError:
        return error_response(request, exc.status_code, "HTTP_ERROR", "Request failed.")
    safe_headers = {
        name: value
        for name, value in (exc.headers or {}).items()
        if name.lower() in {"allow", "retry-after", "www-authenticate"}
    }
    messages = {
        HTTPStatus.UNAUTHORIZED: "Authentication required or invalid credentials.",
    }
    return error_response(
        request,
        status,
        status.name,
        messages.get(status, status.phrase),
        headers=safe_headers,
    )


async def validation_error(
    request: Request, exc: RequestValidationError
) -> JSONResponse:
    return error_response(
        request,
        422,
        "VALIDATION_ERROR",
        "Request validation failed.",
        fields=[
            InvalidField(
                field=(
                    ".".join(str(part) for part in error["loc"][:2])
                    if error["loc"]
                    and error["loc"][0] in {"path", "query", "header", "cookie"}
                    else "body"
                ),
                message="Invalid value.",
            )
            for error in exc.errors()
        ],
    )
