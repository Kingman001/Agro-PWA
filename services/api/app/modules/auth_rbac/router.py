import uuid
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.audit import record_audit_event
from app.core.database import get_db
from app.core.security import AuthenticatedActor, USER_ROLES, get_current_actor, require_roles
from app.modules.auth_rbac.models import UserAccount

router = APIRouter(prefix="/users", tags=["Auth & RBAC"])


class UserOut(BaseModel):
    id: str
    clerk_user_id: str
    email: str
    display_name: str
    role: str
    station: str
    hub_id: str | None
    active: bool
    updated_at: datetime

    model_config = {"from_attributes": True}


class UserCreate(BaseModel):
    clerk_user_id: str = Field(min_length=3, max_length=128)
    email: str = Field(min_length=5, max_length=160)
    display_name: str = Field(min_length=2, max_length=120)
    role: str
    station: str = ""
    hub_id: str | None = None
    active: bool = True


class UserRoleUpdate(BaseModel):
    role: str
    hub_id: str | None = None
    station: str | None = None
    active: bool | None = None


@router.get("/me", response_model=UserOut)
def get_my_profile(
    actor: AuthenticatedActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    user = db.query(UserAccount).filter(UserAccount.id == actor.user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User profile not found.")
    return user


@router.get("", response_model=list[UserOut])
def list_users(
    _actor: AuthenticatedActor = Depends(require_roles(["Administrator", "Field Supervisor"])),
    db: Session = Depends(get_db),
):
    return db.query(UserAccount).order_by(UserAccount.display_name.asc()).all()


@router.post("", response_model=UserOut, status_code=201)
def create_user(
    payload: UserCreate,
    actor: AuthenticatedActor = Depends(require_roles(["Administrator"])),
    db: Session = Depends(get_db),
):
    if payload.role not in USER_ROLES:
        raise HTTPException(status_code=400, detail=f"Invalid role '{payload.role}'.")
    existing = db.query(UserAccount).filter(UserAccount.email == payload.email).first()
    if existing:
        raise HTTPException(status_code=409, detail="Email is already registered.")
    user = UserAccount(id=str(uuid.uuid4()), **payload.model_dump())
    db.add(user)
    record_audit_event(
        db,
        actor_uid=actor.user_id,
        actor_name=actor.display_name,
        actor_role=actor.role,
        action="USER_CREATED",
        target_entity="UserAccount",
        target_id=user.id,
        description=f"Provisioned {user.email} with role {user.role}",
    )
    db.commit()
    db.refresh(user)
    return user


@router.patch("/{user_id}", response_model=UserOut)
def update_user_role(
    user_id: str,
    payload: UserRoleUpdate,
    actor: AuthenticatedActor = Depends(require_roles(["Administrator"])),
    db: Session = Depends(get_db),
):
    if payload.role not in USER_ROLES:
        raise HTTPException(status_code=400, detail=f"Invalid role '{payload.role}'.")
    user = db.query(UserAccount).filter(UserAccount.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    user.role = payload.role
    if payload.hub_id is not None:
        user.hub_id = payload.hub_id
    if payload.station is not None:
        user.station = payload.station
    if payload.active is not None:
        user.active = payload.active
    record_audit_event(
        db,
        actor_uid=actor.user_id,
        actor_name=actor.display_name,
        actor_role=actor.role,
        action="USER_ROLE_UPDATED",
        target_entity="UserAccount",
        target_id=user.id,
        description=f"Updated {user.email} role to {user.role}",
    )
    db.commit()
    db.refresh(user)
    return user
