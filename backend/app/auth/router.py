from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from hmac import compare_digest
from re import fullmatch
from secrets import token_urlsafe
from threading import Lock
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response
from fastapi.security import APIKeyCookie
from sqlalchemy import Engine, delete, func, insert, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert

from ..config import Settings
from ..errors import ErrorResponse
from ..models import Session, User
from .schemas import AuthResponse, AuthResult, Credentials, UserPublic, UserResponse
from .security import (
    PASSWORD_HASHER,
    SESSION_COOKIE,
    SESSION_SECONDS,
    AuthRateLimiter,
    Passwords,
    csrf_token,
    token_digest,
)

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])
cookie = APIKeyCookie(name=SESSION_COOKIE, auto_error=False)
users = User.__table__
sessions = Session.__table__


def errors(*codes: int) -> dict:
    return {code: {"model": ErrorResponse} for code in codes}


class Auth:
    def __init__(self, settings: Settings) -> None:
        assert settings.csrf_secret is not None
        self.key = bytes.fromhex(settings.csrf_secret.get_secret_value())
        self.origin = settings.public_origin
        self.secure = self.origin.startswith("https://")
        self.registration_enabled = (
            settings.registration_enabled
            if settings.registration_enabled is not None
            else settings.api_environment == "development"
        )
        self.passwords = Passwords()
        self.rate = AuthRateLimiter()
        self.prune_lock = Lock()
        self.next_prune = datetime.min.replace(tzinfo=UTC)

    def prune_expired(self, engine: Engine, now: datetime) -> None:
        with self.prune_lock:
            if now >= self.next_prune:
                with engine.begin() as connection:
                    connection.execute(
                        delete(sessions).where(sessions.c.expires_at <= now)
                    )
                self.next_prune = now + timedelta(days=1)


def get_auth(request: Request) -> Auth:
    auth = request.app.state.auth
    if auth is None:
        raise HTTPException(503)
    return auth


AuthSettings = Annotated[Auth, Depends(get_auth)]


def require_origin(request: Request, auth: AuthSettings) -> None:
    if request.headers.getlist("origin") != [auth.origin]:
        raise HTTPException(403)


def public_request(request: Request, auth: AuthSettings) -> None:
    require_origin(request, auth)
    # Uvicorn is started with --no-proxy-headers in the native profile.
    identity = request.client.host if request.client else "unknown"
    auth.rate.check("public-auth", identity, 5)


@dataclass(frozen=True)
class CurrentSession:
    user: UserPublic = field(repr=False)
    digest: str = field(repr=False)
    csrf: str = field(repr=False)


def resolve_session(
    request: Request, auth: AuthSettings, token: Annotated[str | None, Depends(cookie)]
) -> CurrentSession:
    if token is None or fullmatch(r"[A-Za-z0-9_-]{43}", token) is None:
        raise HTTPException(401)
    hashed = token_digest(token)
    with request.app.state.engine.connect() as connection:
        row = connection.execute(
            select(users.c.id, users.c.email, users.c.created_at, sessions.c.csrf_hash)
            .join(sessions, sessions.c.user_id == users.c.id)
            .where(sessions.c.token_hash == hashed, sessions.c.expires_at > func.now())
        ).one_or_none()
    if row is None:
        raise HTTPException(401)
    derived_csrf = csrf_token(auth.key, token)
    if not compare_digest(token_digest(derived_csrf), row.csrf_hash):
        raise HTTPException(401)
    auth.rate.check("signed-in", str(row.id), 60)
    return CurrentSession(
        UserPublic(id=row.id, email=row.email, created_at=row.created_at),
        hashed,
        derived_csrf,
    )


AuthenticatedSession = Annotated[CurrentSession, Depends(resolve_session)]


def require_csrf(
    request: Request,
    auth: AuthSettings,
    session: AuthenticatedSession,
    csrf: Annotated[str | None, Header(alias="X-CSRF-Token")] = None,
) -> CurrentSession:
    require_origin(request, auth)
    if (
        csrf is None
        or request.headers.getlist("x-csrf-token") != [csrf]
        or fullmatch(r"[0-9a-f]{64}", csrf) is None
        or not compare_digest(csrf, session.csrf)
    ):
        raise HTTPException(403)
    return session


@router.post(
    "/register",
    status_code=201,
    operation_id="authRegister",
    dependencies=[Depends(public_request)],
    responses=errors(403, 409, 422, 429, 503),
)
def register(
    request: Request, credentials: Credentials, auth: AuthSettings
) -> UserResponse:
    if not auth.registration_enabled:
        raise HTTPException(403)
    hashed = auth.passwords.hash(credentials.password.get_secret_value())
    with request.app.state.engine.begin() as connection:
        user = (
            connection.execute(
                pg_insert(users)
                .values(email=credentials.email, password_hash=hashed)
                .on_conflict_do_nothing(index_elements=[users.c.email])
                .returning(users.c.id, users.c.email, users.c.created_at)
            )
            .mappings()
            .one_or_none()
        )
        if user is None:
            raise HTTPException(409)
    return UserResponse(
        data=UserPublic.model_validate(user), request_id=request.state.request_id
    )


@router.post(
    "/login",
    operation_id="authLogin",
    dependencies=[Depends(public_request)],
    responses=errors(401, 403, 422, 429, 503),
)
def login(
    request: Request, response: Response, credentials: Credentials, auth: AuthSettings
) -> AuthResponse:
    engine = request.app.state.engine
    with engine.connect() as connection:
        user = connection.execute(
            select(users).where(users.c.email == credentials.email)
        ).one_or_none()

    password = credentials.password.get_secret_value()
    stored = user.password_hash if user else None
    if not auth.passwords.verify(password, stored):
        raise HTTPException(401)
    assert user is not None
    rehash = (
        auth.passwords.hash(password)
        if PASSWORD_HASHER.check_needs_rehash(stored)
        else None
    )
    now = datetime.now(UTC)
    auth.prune_expired(engine, now)
    token = token_urlsafe(32)
    csrf = csrf_token(auth.key, token)
    prior_token = request.cookies.get(SESSION_COOKIE)
    with engine.begin() as connection:
        if rehash is not None:
            connection.execute(
                update(users)
                .where(users.c.id == user.id, users.c.password_hash == stored)
                .values(password_hash=rehash)
            )
        if prior_token and fullmatch(r"[A-Za-z0-9_-]{43}", prior_token):
            connection.execute(
                delete(sessions).where(
                    sessions.c.token_hash == token_digest(prior_token)
                )
            )
        connection.execute(
            insert(sessions).values(
                token_hash=token_digest(token),
                user_id=user.id,
                csrf_hash=token_digest(csrf),
                expires_at=now + timedelta(seconds=SESSION_SECONDS),
            )
        )
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=SESSION_SECONDS,
        path="/",
        secure=auth.secure,
        httponly=True,
        samesite="lax",
    )
    return AuthResponse(
        data=AuthResult(
            user=UserPublic(id=user.id, email=user.email, created_at=user.created_at),
            csrf_token=csrf,
        ),
        request_id=request.state.request_id,
    )


@router.get("/me", operation_id="authMe", responses=errors(401, 429, 503))
def me(request: Request, session: AuthenticatedSession) -> AuthResponse:
    return AuthResponse(
        data=AuthResult(user=session.user, csrf_token=session.csrf),
        request_id=request.state.request_id,
    )


@router.post(
    "/logout",
    status_code=204,
    operation_id="authLogout",
    responses=errors(401, 403, 422, 429, 503),
)
def logout(
    request: Request,
    auth: AuthSettings,
    session: Annotated[CurrentSession, Depends(require_csrf)],
) -> Response:
    with request.app.state.engine.begin() as connection:
        connection.execute(
            delete(sessions).where(sessions.c.token_hash == session.digest)
        )
    response = Response(status_code=204)
    response.delete_cookie(
        SESSION_COOKIE, path="/", secure=auth.secure, httponly=True, samesite="lax"
    )
    return response
