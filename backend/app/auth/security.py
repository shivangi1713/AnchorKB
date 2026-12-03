from collections import deque
from hashlib import sha256
from hmac import digest
from math import ceil
from secrets import token_urlsafe
from threading import BoundedSemaphore, Lock
from time import monotonic

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import HTTPException

SESSION_COOKIE = "anchorkb_session"
SESSION_SECONDS = 24 * 60 * 60
PASSWORD_HASHER = PasswordHasher(memory_cost=32768, time_cost=3, parallelism=1)


def token_digest(token: str) -> str:
    return sha256(token.encode("ascii")).hexdigest()


class Passwords:
    def __init__(self) -> None:
        self.slots = BoundedSemaphore(2)
        self.dummy_hash = self.hash(token_urlsafe(32))

    def hash(self, password: str) -> str:
        with self.slots:
            return PASSWORD_HASHER.hash(password)

    def verify(self, password: str, stored: str | None) -> bool:
        with self.slots:
            try:
                PASSWORD_HASHER.verify(stored or self.dummy_hash, password)
            except (InvalidHashError, VerificationError):
                return False
        return stored is not None


def csrf_token(key: bytes, token: str) -> str:
    return digest(key, token.encode("ascii"), "sha256").hex()


class AuthRateLimiter:
    """Process-local sliding windows for the single native API worker."""

    def __init__(self) -> None:
        self.windows: dict[tuple[str, str], deque[float]] = {}
        self.lock = Lock()
        self.prune_after = 0.0

    def check(self, bucket: str, identity: str, limit: int) -> None:
        key = (bucket, identity)
        with self.lock:
            now = monotonic()
            cutoff = now - 60
            if now >= self.prune_after:
                self.windows = {
                    item: times
                    for item, times in self.windows.items()
                    if times[-1] > cutoff
                }
                self.prune_after = now + 60
            if key not in self.windows and len(self.windows) >= 4096:
                raise rate_limit_error(60)
            times = self.windows.setdefault(key, deque())
            while times and times[0] <= cutoff:
                times.popleft()
            if len(times) >= limit:
                raise rate_limit_error(max(1, ceil(times[0] - cutoff)))
            times.append(now)


def rate_limit_error(retry_after: int) -> HTTPException:
    return HTTPException(429, headers={"Retry-After": str(retry_after)})
