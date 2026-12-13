import uuid
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.audit import record_audit_event
from app.core.database import get_db
from app.core.security import AuthenticatedActor, require_permission
from app.modules.farmers.models import Farmer
from app.modules.programmes.models import AgriculturalProgramme, ProgrammeEnrollment

router = APIRouter(prefix="/programmes", tags=["Agricultural Programmes"])


class ProgrammeOut(BaseModel):
    id: str
    programme_code: str
    name: str
    season: str
    sponsor: str
    hub_id: str | None
    target_crops: list[str]
    input_package_summary: str
    expected_offtake_price_per_kg_ngn: float | None
    status: str

    model_config = {"from_attributes": True}


class ProgrammeCreate(BaseModel):
    programme_code: str = Field(min_length=2, max_length=32)
    name: str = Field(min_length=3, max_length=140)
    season: str
    sponsor: str
    hub_id: str | None = None
    target_crops: list[str] = Field(min_length=1)
    input_package_summary: str = ""
    expected_offtake_price_per_kg_ngn: float | None = None
    status: str = Field(default="Active", pattern="^(Draft|Active|Closed)$")


class EnrollmentCreate(BaseModel):
    farmer_id: str
    allocated_hectares: float = Field(ge=0)
    input_credit_ngn: float = Field(ge=0, default=0.0)


class EnrollmentOut(BaseModel):
    id: str
    programme_id: str
    farmer_id: str
    farmer_group_id: str
    allocated_hectares: float
    input_credit_ngn: float
    status: str

    model_config = {"from_attributes": True}


@router.get("", response_model=list[ProgrammeOut])
def list_programmes(
    _actor: AuthenticatedActor = Depends(require_permission("programmes:read")),
    db: Session = Depends(get_db),
):
    return db.query(AgriculturalProgramme).order_by(AgriculturalProgramme.created_at.desc()).all()


@router.post("", response_model=ProgrammeOut, status_code=201)
def create_programme(
    payload: ProgrammeCreate,
    actor: AuthenticatedActor = Depends(require_permission("programmes:write")),
    db: Session = Depends(get_db),
):
    prog = AgriculturalProgramme(id=str(uuid.uuid4()), **payload.model_dump())
    db.add(prog)
    record_audit_event(
        db,
        actor_uid=actor.user_id,
        actor_name=actor.display_name,
        actor_role=actor.role,
        action="PROGRAMME_CREATED",
        target_entity="AgriculturalProgramme",
        target_id=prog.id,
        description=f"Created programme {prog.name} ({prog.season})",
    )
    db.commit()
    db.refresh(prog)
    return prog


@router.get("/{programme_id}/enrollments", response_model=list[EnrollmentOut])
def list_enrollments(
    programme_id: str,
    _actor: AuthenticatedActor = Depends(require_permission("programmes:read")),
    db: Session = Depends(get_db),
):
    return (
        db.query(ProgrammeEnrollment)
        .filter(ProgrammeEnrollment.programme_id == programme_id)
        .all()
    )


@router.post("/{programme_id}/enrollments", response_model=EnrollmentOut, status_code=201)
def enroll_farmer_in_programme(
    programme_id: str,
    payload: EnrollmentCreate,
    actor: AuthenticatedActor = Depends(require_permission("programmes:write")),
    db: Session = Depends(get_db),
):
    prog = db.query(AgriculturalProgramme).filter(AgriculturalProgramme.id == programme_id).first()
    if not prog:
        raise HTTPException(status_code=404, detail="Programme not found.")
    farmer = db.query(Farmer).filter(Farmer.id == payload.farmer_id).first()
    if not farmer:
        raise HTTPException(status_code=422, detail="Farmer not found.")

    dup = (
        db.query(ProgrammeEnrollment)
        .filter(
            ProgrammeEnrollment.programme_id == programme_id,
            ProgrammeEnrollment.farmer_id == farmer.id,
        )
        .first()
    )
    if dup:
        raise HTTPException(status_code=409, detail="Farmer is already enrolled in this programme.")

    enr = ProgrammeEnrollment(
        id=str(uuid.uuid4()),
        programme_id=programme_id,
        farmer_id=farmer.id,
        farmer_group_id=farmer.farmer_group_id,
        allocated_hectares=payload.allocated_hectares,
        input_credit_ngn=payload.input_credit_ngn,
    )
    db.add(enr)
    record_audit_event(
        db,
        actor_uid=actor.user_id,
        actor_name=actor.display_name,
        actor_role=actor.role,
        action="PROGRAMME_FARMER_ENROLLED",
        target_entity="ProgrammeEnrollment",
        target_id=enr.id,
        description=f"Enrolled farmer {farmer.full_name} into {prog.name}",
    )
    db.commit()
    db.refresh(enr)
    return enr
