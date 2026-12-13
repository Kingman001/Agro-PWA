import uuid
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.audit import record_audit_event
from app.core.database import get_db
from app.core.security import AuthenticatedActor, get_current_actor, require_permission, require_roles
from app.modules.orgs_hubs.models import AgroHub, FarmerGroup

router = APIRouter(prefix="/orgs", tags=["Agro Hubs & Farmer Groups"])


class AgroHubOut(BaseModel):
    id: str
    hub_code: str
    name: str
    state: str
    managed_lgas: list[str]
    manager_name: str
    manager_phone: str
    version: int

    model_config = {"from_attributes": True}


class AgroHubCreate(BaseModel):
    id: str | None = None
    hub_code: str = Field(min_length=2, max_length=32)
    name: str = Field(min_length=2, max_length=120)
    state: str = Field(min_length=2, max_length=80)
    managed_lgas: list[str] = Field(min_length=1)
    manager_name: str
    manager_phone: str


class FarmerGroupOut(BaseModel):
    id: str
    group_code: str
    name: str
    lga: str
    hub_id: str
    group_head_farmer_id: str | None
    group_head_name: str
    group_head_phone: str
    cooperative: str | None
    version: int

    model_config = {"from_attributes": True}


class FarmerGroupCreate(BaseModel):
    id: str | None = None
    group_code: str = Field(min_length=2, max_length=32)
    name: str = Field(min_length=2, max_length=120)
    lga: str = Field(min_length=2, max_length=80)
    group_head_farmer_id: str | None = None
    group_head_name: str
    group_head_phone: str
    cooperative: str | None = None


def resolve_hub_for_lga(db: Session, lga: str) -> AgroHub | None:
    lga_norm = lga.strip().lower()
    for hub in db.query(AgroHub).all():
        if any(item.strip().lower() == lga_norm for item in (hub.managed_lgas or [])):
            return hub
    return None


@router.get("/hubs", response_model=list[AgroHubOut])
def list_hubs(
    _actor: AuthenticatedActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    return db.query(AgroHub).order_by(AgroHub.name.asc()).all()


@router.post("/hubs", response_model=AgroHubOut, status_code=201)
def create_hub(
    payload: AgroHubCreate,
    actor: AuthenticatedActor = Depends(require_roles(["Administrator"])),
    db: Session = Depends(get_db),
):
    hub = AgroHub(
        id=payload.id or str(uuid.uuid4()),
        hub_code=payload.hub_code,
        name=payload.name,
        state=payload.state,
        managed_lgas=payload.managed_lgas,
        manager_name=payload.manager_name,
        manager_phone=payload.manager_phone,
    )
    db.add(hub)
    record_audit_event(
        db,
        actor_uid=actor.user_id,
        actor_name=actor.display_name,
        actor_role=actor.role,
        action="AGRO_HUB_CREATED",
        target_entity="AgroHub",
        target_id=hub.id,
        description=f"Created hub {hub.name} covering LGAs {', '.join(hub.managed_lgas)}",
    )
    db.commit()
    db.refresh(hub)
    return hub


@router.get("/groups", response_model=list[FarmerGroupOut])
def list_groups(
    hub_id: str | None = None,
    lga: str | None = None,
    _actor: AuthenticatedActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    q = db.query(FarmerGroup)
    if hub_id:
        q = q.filter(FarmerGroup.hub_id == hub_id)
    if lga:
        q = q.filter(FarmerGroup.lga == lga)
    return q.order_by(FarmerGroup.name.asc()).all()


@router.post("/groups", response_model=FarmerGroupOut, status_code=201)
def create_group(
    payload: FarmerGroupCreate,
    actor: AuthenticatedActor = Depends(require_permission("groups:create", "farmers:create")),
    db: Session = Depends(get_db),
):
    hub = resolve_hub_for_lga(db, payload.lga)
    if not hub:
        raise HTTPException(
            status_code=422,
            detail=f"No AgroHub is configured to govern LGA '{payload.lga}'.",
        )
    group = FarmerGroup(
        id=payload.id or str(uuid.uuid4()),
        group_code=payload.group_code,
        name=payload.name,
        lga=payload.lga,
        hub_id=hub.id,
        group_head_farmer_id=payload.group_head_farmer_id,
        group_head_name=payload.group_head_name,
        group_head_phone=payload.group_head_phone,
        cooperative=payload.cooperative,
    )
    db.add(group)
    record_audit_event(
        db,
        actor_uid=actor.user_id,
        actor_name=actor.display_name,
        actor_role=actor.role,
        action="FARMER_GROUP_CREATED",
        target_entity="FarmerGroup",
        target_id=group.id,
        description=f"Created Farmer Group {group.name} under {hub.name} (Head: {group.group_head_name})",
    )
    db.commit()
    db.refresh(group)
    return group
