from dataclasses import dataclass
from typing import Callable, Iterable
import jwt
from jwt import PyJWKClient
from fastapi import Depends, HTTPException, Header, status
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.database import get_db

USER_ROLES = (
    "Administrator",
    "Field Officer",
    "Field Supervisor",
    "Registration Officer",
    "Warehouse Officer",
    "Management Viewer",
)

PERMISSIONS_MATRIX: dict[str, set[str]] = {
    "Administrator": {"*"},
    "Field Supervisor": {
        "farmers:read",
        "farmers:update",
        "farmers:verify",
        "farms:read",
        "farms:create",
        "farms:update",
        "crops:read",
        "crops:write",
        "monitoring:read",
        "monitoring:review",
        "warehouse:read",
        "programmes:read",
        "programmes:write",
        "conflicts:review",
        "conflicts:resolve",
        "reports:read",
        "audit:read",
        "media:write",
        "sync:write",
    },
    "Field Officer": {
        "farmers:read",
        "farmers:create",
        "farmers:update_basic",
        "farms:read",
        "farms:create",
        "farms:update",
        "crops:read",
        "crops:write",
        "monitoring:read",
        "monitoring:create",
        "programmes:read",
        "reports:read",
        "calls:initiate",
        "media:write",
        "sync:write",
    },
    "Registration Officer": {
        "farmers:read",
        "farmers:create",
        "farmers:update_kyc",
        "groups:create",
        "farms:read",
        "programmes:read",
        "calls:initiate",
        "media:write",
        "sync:write",
    },
    "Warehouse Officer": {
        "warehouse:read",
        "warehouse:transact",
        "warehouse:items",
        "reports:read",
    },
    "Management Viewer": {
        "farmers:read",
        "farms:read",
        "crops:read",
        "monitoring:read",
        "warehouse:read",
        "programmes:read",
        "reports:read",
        "audit:read",
    },
}


@dataclass
class AuthenticatedActor:
    user_id: str
    clerk_user_id: str
    email: str
    display_name: str
    role: str
    hub_id: str | None = None


_jwks_client_cache: dict[str, PyJWKClient] = {}


def _get_jwks_client(jwks_url: str) -> PyJWKClient:
    if jwks_url not in _jwks_client_cache:
        _jwks_client_cache[jwks_url] = PyJWKClient(jwks_url)
    return _jwks_client_cache[jwks_url]


def verify_clerk_jwt(token: str, settings: Settings) -> dict:
    if not settings.CLERK_JWKS_URL:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Clerk JWKS URL is not configured on the API server.",
        )
    try:
        jwks_client = _get_jwks_client(settings.CLERK_JWKS_URL)
        signing_key = jwks_client.get_signing_key_from_jwt(token)
        decode_kwargs: dict = {
            "algorithms": ["RS256"],
            "options": {"verify_aud": bool(settings.CLERK_AUDIENCE)},
        }
        if settings.CLERK_AUDIENCE:
            decode_kwargs["audience"] = settings.CLERK_AUDIENCE
        if settings.CLERK_ISSUER:
            decode_kwargs["issuer"] = settings.CLERK_ISSUER
        return jwt.decode(token, signing_key.key, **decode_kwargs)
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid authentication token: {exc}",
        ) from exc


def get_current_actor(
    authorization: str | None = Header(default=None),
    x_dev_user_id: str | None = Header(default=None),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AuthenticatedActor:
    from app.modules.auth_rbac.models import UserAccount

    # Strict Clerk Bearer JWT verification path
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization.split(" ", 1)[1].strip()
        claims = verify_clerk_jwt(token, settings)
        clerk_sub = claims.get("sub")
        if not clerk_sub:
            raise HTTPException(status_code=401, detail="Token missing Clerk subject claim.")

        user = (
            db.query(UserAccount)
            .filter(UserAccount.clerk_user_id == clerk_sub, UserAccount.active.is_(True))
            .first()
        )
        if not user:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Authenticated Clerk account is not provisioned or active in Glean Agro.",
            )
        return AuthenticatedActor(
            user_id=user.id,
            clerk_user_id=user.clerk_user_id,
            email=user.email,
            display_name=user.display_name,
            role=user.role,
            hub_id=user.hub_id,
        )

    # Explicit development/test bypass only when ALLOW_DEV_AUTH_BYPASS=true
    if settings.ALLOW_DEV_AUTH_BYPASS and x_dev_user_id:
        user = (
            db.query(UserAccount)
            .filter(UserAccount.id == x_dev_user_id, UserAccount.active.is_(True))
            .first()
        )
        if user:
            return AuthenticatedActor(
                user_id=user.id,
                clerk_user_id=user.clerk_user_id,
                email=user.email,
                display_name=user.display_name,
                role=user.role,
                hub_id=user.hub_id,
            )

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Missing or invalid Bearer authentication token.",
    )


def has_permission(role: str, required: str) -> bool:
    perms = PERMISSIONS_MATRIX.get(role, set())
    return "*" in perms or required in perms


def require_permission(*permissions: str) -> Callable[[AuthenticatedActor], AuthenticatedActor]:
    def dependency(actor: AuthenticatedActor = Depends(get_current_actor)) -> AuthenticatedActor:
        if not any(has_permission(actor.role, perm) for perm in permissions):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Role '{actor.role}' lacks required permission(s): {', '.join(permissions)}",
            )
        return actor

    return dependency


def require_roles(roles: Iterable[str]) -> Callable[[AuthenticatedActor], AuthenticatedActor]:
    allowed = set(roles)

    def dependency(actor: AuthenticatedActor = Depends(get_current_actor)) -> AuthenticatedActor:
        if actor.role not in allowed and actor.role != "Administrator":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Role '{actor.role}' is not authorized for this operation.",
            )
        return actor

    return dependency
