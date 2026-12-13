import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.core.audit import record_audit_event
from app.core.database import get_db
from app.core.security import AuthenticatedActor, require_permission
from app.modules.farmers.models import Farmer
from app.modules.orgs_hubs.models import AgroHub, FarmerGroup
from app.modules.orgs_hubs.router import resolve_hub_for_lga

router = APIRouter(prefix="/farmers", tags=["Farmer Management"])


class FarmerOut(BaseModel):
    id: str
    registration_number: str
    full_name: str
    national_id: str
    phone: str
    gender: str
    date_of_birth: str
    community: str
    lga: str
    hub_id: str
    farmer_group_id: str
    cooperative: str
    crops: list[str]
    primary_crop: str
    farm_size_estimate_ha: float
    status: str
    photo_media_id: str | None
    national_id_photo_media_id: str | None
    gps_latitude: float | None
    gps_longitude: float | None
    gps_accuracy_meters: float | None
    registered_by: str
    registered_at: datetime
    updated_at: datetime
    version: int

    model_config = {"from_attributes": True}


class FarmerCreate(BaseModel):
    id: str | None = None
    registration_number: str = Field(min_length=3, max_length=32)
    full_name: str = Field(min_length=2, max_length=120)
    national_id: str = ""
    phone: str = Field(min_length=6, max_length=24)
    gender: str = Field(pattern="^(Male|Female|Other)$")
    date_of_birth: str
    community: str = Field(min_length=2, max_length=80)
    lga: str = Field(min_length=2, max_length=80)
    farmer_group_id: str
    cooperative: str = ""
    crops: list[str] = Field(min_length=1)
    farm_size_estimate_ha: float = Field(ge=0, default=0.0)
    status: str = Field(
        default="Pending Verification",
        pattern="^(Active|Pending Verification|Suspended)$",
    )
    photo_media_id: str | None = None
    national_id_photo_media_id: str | None = None
    gps_latitude: float | None = None
    gps_longitude: float | None = None
    gps_accuracy_meters: float | None = None


class FarmerUpdate(BaseModel):
    full_name: str | None = None
    phone: str | None = None
    community: str | None = None
    lga: str | None = None
    farmer_group_id: str | None = None
    cooperative: str | None = None
    crops: list[str] | None = None
    farm_size_estimate_ha: float | None = None
    status: str | None = None
    photo_media_id: str | None = None
    base_version: int = Field(ge=1)


def validate_and_resolve_farmer_org(
    db: Session, lga: str, farmer_group_id: str
) -> tuple[AgroHub, FarmerGroup]:
    hub = resolve_hub_for_lga(db, lga)
    if not hub:
        raise HTTPException(
            status_code=422,
            detail=f"LGA '{lga}' is not assigned to any Glean Agro Hub.",
        )
    group = db.query(FarmerGroup).filter(FarmerGroup.id == farmer_group_id).first()
    if not group:
        raise HTTPException(
            status_code=422,
            detail=f"Farmer group '{farmer_group_id}' does not exist.",
        )
    if group.hub_id != hub.id:
        raise HTTPException(
            status_code=422,
            detail=f"Farmer group '{group.name}' belongs to hub '{group.hub_id}', but LGA '{lga}' is governed by '{hub.name}'.",
        )
    return hub, group


@router.get("", response_model=list[FarmerOut])
def search_farmers(
    q: str | None = Query(default=None, description="Full-text search across name, reg ID, group ID/code, community"),
    status_filter: str | None = Query(default=None, alias="status", description="ALL | ACTIVE | INACTIVE | Active | Pending Verification | Suspended"),
    hub_id: str | None = None,
    farmer_group_id: str | None = None,
    _actor: AuthenticatedActor = Depends(require_permission("farmers:read")),
    db: Session = Depends(get_db),
):
    query = db.query(Farmer)
    if hub_id:
        query = query.filter(Farmer.hub_id == hub_id)
    if farmer_group_id:
        query = query.filter(Farmer.farmer_group_id == farmer_group_id)

    if status_filter:
        upper = status_filter.upper()
        if upper == "ACTIVE":
            query = query.filter(Farmer.status == "Active")
        elif upper == "INACTIVE":
            query = query.filter(Farmer.status != "Active")
        elif upper != "ALL":
            query = query.filter(Farmer.status == status_filter)

    if q and q.strip():
        tokens = [t.strip() for t in q.strip().split() if t.strip()]
        group_ids_matching_code: dict[str, list[str]] = {}
        for tok in tokens:
            matched_groups = (
                db.query(FarmerGroup.id)
                .filter(
                    or_(
                        FarmerGroup.group_code.ilike(f"%{tok}%"),
                        FarmerGroup.name.ilike(f"%{tok}%"),
                        FarmerGroup.id.ilike(f"%{tok}%"),
                    )
                )
                .all()
            )
            group_ids_matching_code[tok] = [g[0] for g in matched_groups]

        for tok in tokens:
            like = f"%{tok}%"
            clauses = [
                Farmer.full_name.ilike(like),
                Farmer.registration_number.ilike(like),
                Farmer.id.ilike(like),
                Farmer.farmer_group_id.ilike(like),
                Farmer.community.ilike(like),
                Farmer.lga.ilike(like),
                Farmer.phone.ilike(like),
                Farmer.national_id.ilike(like),
            ]
            if group_ids_matching_code[tok]:
                clauses.append(Farmer.farmer_group_id.in_(group_ids_matching_code[tok]))
            query = query.filter(or_(*clauses))

    return query.order_by(Farmer.updated_at.desc()).all()


@router.get("/{farmer_id}", response_model=FarmerOut)
def get_farmer(
    farmer_id: str,
    _actor: AuthenticatedActor = Depends(require_permission("farmers:read")),
    db: Session = Depends(get_db),
):
    farmer = db.query(Farmer).filter(Farmer.id == farmer_id).first()
    if not farmer:
        raise HTTPException(status_code=404, detail="Farmer not found.")
    return farmer


@router.post("", response_model=FarmerOut, status_code=201)
def register_farmer(
    payload: FarmerCreate,
    actor: AuthenticatedActor = Depends(require_permission("farmers:create")),
    db: Session = Depends(get_db),
):
    hub, group = validate_and_resolve_farmer_org(db, payload.lga, payload.farmer_group_id)
    dup = (
        db.query(Farmer)
        .filter(Farmer.registration_number == payload.registration_number)
        .first()
    )
    if dup:
        raise HTTPException(
            status_code=409,
            detail=f"Registration number '{payload.registration_number}' already exists.",
        )

    crops = [c.strip() for c in payload.crops if c.strip()]
    farmer = Farmer(
        id=payload.id or str(uuid.uuid4()),
        registration_number=payload.registration_number,
        full_name=payload.full_name,
        national_id=payload.national_id,
        phone=payload.phone,
        gender=payload.gender,
        date_of_birth=payload.date_of_birth,
        community=payload.community,
        lga=payload.lga,
        hub_id=hub.id,
        farmer_group_id=group.id,
        cooperative=payload.cooperative or group.cooperative or group.name,
        crops=crops,
        primary_crop=crops[0],
        farm_size_estimate_ha=payload.farm_size_estimate_ha,
        status=payload.status,
        photo_media_id=payload.photo_media_id,
        national_id_photo_media_id=payload.national_id_photo_media_id,
        gps_latitude=payload.gps_latitude,
        gps_longitude=payload.gps_longitude,
        gps_accuracy_meters=payload.gps_accuracy_meters,
        registered_by=actor.user_id,
        version=1,
    )
    db.add(farmer)
    record_audit_event(
        db,
        actor_uid=actor.user_id,
        actor_name=actor.display_name,
        actor_role=actor.role,
        action="FARMER_ENROLLED_REGISTRY",
        target_entity="Farmer",
        target_id=farmer.id,
        description=f"Enrolled {farmer.full_name} ({farmer.registration_number}) in {hub.name} / {group.name}",
    )
    db.commit()
    db.refresh(farmer)
    return farmer


@router.patch("/{farmer_id}", response_model=FarmerOut)
def update_farmer(
    farmer_id: str,
    payload: FarmerUpdate,
    actor: AuthenticatedActor = Depends(
        require_permission("farmers:update", "farmers:update_kyc", "farmers:update_basic", "farmers:verify")
    ),
    db: Session = Depends(get_db),
):
    farmer = db.query(Farmer).filter(Farmer.id == farmer_id).first()
    if not farmer:
        raise HTTPException(status_code=404, detail="Farmer not found.")

    if payload.base_version != farmer.version:
        raise HTTPException(
            status_code=409,
            detail=f"Version conflict on Farmer '{farmer.full_name}': server is v{farmer.version}, client sent base v{payload.base_version}. Use /api/v1/sync/push to queue for supervisor review.",
        )

    if payload.status is not None and payload.status != farmer.status:
        if actor.role not in {"Administrator", "Field Supervisor"}:
            raise HTTPException(
                status_code=403,
                detail="Only Field Supervisors or Administrators can change farmer verification status.",
            )
        farmer.status = payload.status

    new_lga = payload.lga or farmer.lga
    new_group_id = payload.farmer_group_id or farmer.farmer_group_id
    if payload.lga is not None or payload.farmer_group_id is not None:
        hub, group = validate_and_resolve_farmer_org(db, new_lga, new_group_id)
        farmer.lga = new_lga
        farmer.hub_id = hub.id
        farmer.farmer_group_id = group.id

    if payload.full_name is not None:
        farmer.full_name = payload.full_name
    if payload.phone is not None:
        farmer.phone = payload.phone
    if payload.community is not None:
        farmer.community = payload.community
    if payload.cooperative is not None:
        farmer.cooperative = payload.cooperative
    if payload.crops is not None and len(payload.crops) > 0:
        farmer.crops = payload.crops
        farmer.primary_crop = payload.crops[0]
    if payload.farm_size_estimate_ha is not None:
        farmer.farm_size_estimate_ha = payload.farm_size_estimate_ha
    if payload.photo_media_id is not None:
        farmer.photo_media_id = payload.photo_media_id

    farmer.version += 1
    farmer.updated_at = datetime.now(timezone.utc)
    record_audit_event(
        db,
        actor_uid=actor.user_id,
        actor_name=actor.display_name,
        actor_role=actor.role,
        action="FARMER_UPDATED",
        target_entity="Farmer",
        target_id=farmer.id,
        description=f"Updated farmer {farmer.full_name} to v{farmer.version}",
    )
    db.commit()
    db.refresh(farmer)
    return farmer
