import base64, hashlib, hmac, json, time
from typing import Callable, Optional
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from fastapi import Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.models import User
from app.models.enums import Role


def _b64e(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64d(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def _sign(payload_b64: str) -> str:
    digest = hmac.new(settings.SECRET_KEY.encode(), payload_b64.encode("ascii"), hashlib.sha256).digest()
    return _b64e(digest)


def create_access_token(user_id: int, expires_minutes: Optional[int] = None) -> str:
    minutes = expires_minutes if expires_minutes is not None else settings.ACCESS_TOKEN_EXPIRE_MINUTES
    claims = {"sub": user_id, "exp": int(time.time()) + minutes * 60}
    payload_b64 = _b64e(json.dumps(claims, separators=(",", ":")).encode())
    return f"{payload_b64}.{_sign(payload_b64)}"


def decode_access_token(token: str) -> Optional[dict]:
    try:
        payload_b64, signature = token.split(".")
        if not hmac.compare_digest(signature, _sign(payload_b64)):
            return None
        claims = json.loads(_b64d(payload_b64))
        if int(claims["exp"]) < time.time():
            return None
        int(claims["sub"])
        return claims
    except Exception:
        return None


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=detail,
                         headers={"WWW-Authenticate": "Bearer"})

bearer_scheme = HTTPBearer(auto_error=False)  # False so we keep our own 401 message
def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None:
        raise _unauthorized("Please sign in to continue")
    claims = decode_access_token(credentials.credentials.strip())
    if claims is None:
        raise _unauthorized("Your session has expired. Please sign in again")
    user = db.query(User).filter(User.id == int(claims["sub"])).first()
    if user is None:
        raise _unauthorized("Your session is no longer valid. Please sign in again")
    return user


def require_roles(*roles: Role) -> Callable[..., User]:
    def dependency(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN,
                                detail="You do not have permission to do this")
        return user
    return dependency


any_user = get_current_user
admin_only = require_roles(Role.ADMINISTRATOR)
staff_or_admin = require_roles(Role.STAFF, Role.ADMINISTRATOR)