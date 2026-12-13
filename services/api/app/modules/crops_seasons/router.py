import uuid
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.audit import record_audit_event
from app.core.database import get_db
from app.core.security import AuthenticatedActor, require_permission
from app.modules.crops_seasons.models import CropDefinition, CropPlantingCycle
from app.modules.farms_gis.models import FarmPlot

router = APIRouter(prefix="/crops", tags=["Crop Management"])


class CropDefinitionOut(BaseModel):
    id: str
    crop_code: str
    name: str
    category: str
    expected_cycle_days: int
    standard_yield_kg_per_ha: float
    active: bool

    model_config = {"from_attributes": True}


class CropDefinitionCreate(BaseModel):
    crop_code: str
    name: str
    category: str
    expected_cycle_days: int = Field(gt=0)
    standard_yield_kg_per_ha: float = Field(gt=0)


class PlantingCycleOut(BaseModel):
    id: str
    farm_plot_id: str
    farmer_id: str
    crop_id: str
    crop_name: str
    season_name: str
    variety: str
    planted_area_ha: float
    planting_date: str
    expected_harvest_date: str | None
    actual_harvest_date: str | None
    expected_yield_kg: float
    harvested_yield_kg: float
    status: str

    model_config = {"from_attributes": True}


class PlantingCycleCreate(BaseModel):
    farm_plot_id: str
    crop_id: str
    season_name: str
    variety: str = "Standard Certified"
    planted_area_ha: float = Field(gt=0)
    planting_date: str
    expected_harvest_date: str | None = None


@router.get("/catalog", response_model=list[CropDefinitionOut])
def list_crop_catalog(
    _actor: AuthenticatedActor = Depends(require_permission("crops:read")),
    db: Session = Depends(get_db),
):
    return db.query(CropDefinition).filter(CropDefinition.active.is_(True)).all()


@router.post("/catalog", response_model=CropDefinitionOut, status_code=201)
def create_crop_definition(
    payload: CropDefinitionCreate,
    actor: AuthenticatedActor = Depends(require_permission("crops:write")),
    db: Session = Depends(get_db),
):
    crop = CropDefinition(id=str(uuid.uuid4()), **payload.model_dump())
    db.add(crop)
    record_audit_event(
        db,
        actor_uid=actor.user_id,
        actor_name=actor.display_name,
        actor_role=actor.role,
        action="CROP_CATALOG_ADDED",
        target_entity="CropDefinition",
        target_id=crop.id,
        description=f"Added crop {crop.name} ({crop.crop_code})",
    )
    db.commit()
    db.refresh(crop)
    return crop


@router.get("/cycles", response_model=list[PlantingCycleOut])
def list_planting_cycles(
    farm_plot_id: str | None = None,
    farmer_id: str | None = None,
    season_name: str | None = None,
    _actor: AuthenticatedActor = Depends(require_permission("crops:read")),
    db: Session = Depends(get_db),
):
    q = db.query(CropPlantingCycle)
    if farm_plot_id:
        q = q.filter(CropPlantingCycle.farm_plot_id == farm_plot_id)
    if farmer_id:
        q = q.filter(CropPlantingCycle.farmer_id == farmer_id)
    if season_name:
        q = q.filter(CropPlantingCycle.season_name == season_name)
    return q.all()


@router.post("/cycles", response_model=PlantingCycleOut, status_code=201)
def create_planting_cycle(
    payload: PlantingCycleCreate,
    actor: AuthenticatedActor = Depends(require_permission("crops:write")),
    db: Session = Depends(get_db),
):
    plot = db.query(FarmPlot).filter(FarmPlot.id == payload.farm_plot_id).first()
    if not plot:
        raise HTTPException(status_code=422, detail="Referenced farm plot does not exist.")
    crop = db.query(CropDefinition).filter(CropDefinition.id == payload.crop_id).first()
    if not crop:
        raise HTTPException(status_code=422, detail="Referenced crop definition does not exist.")
    if payload.planted_area_ha > plot.area_hectares * 1.1:
        raise HTTPException(
            status_code=422,
            detail=f"Planted area ({payload.planted_area_ha} Ha) exceeds mapped plot boundary ({plot.area_hectares} Ha).",
        )

    cycle = CropPlantingCycle(
        id=str(uuid.uuid4()),
        farm_plot_id=plot.id,
        farmer_id=plot.farmer_id,
        crop_id=crop.id,
        crop_name=crop.name,
        season_name=payload.season_name,
        variety=payload.variety,
        planted_area_ha=payload.planted_area_ha,
        planting_date=payload.planting_date,
        expected_harvest_date=payload.expected_harvest_date,
        expected_yield_kg=round(payload.planted_area_ha * crop.standard_yield_kg_per_ha, 2),
        status="Vegetative",
    )
    db.add(cycle)
    record_audit_event(
        db,
        actor_uid=actor.user_id,
        actor_name=actor.display_name,
        actor_role=actor.role,
        action="CROP_CYCLE_RECORDED",
        target_entity="CropPlantingCycle",
        target_id=cycle.id,
        description=f"Recorded {crop.name} ({payload.planted_area_ha} Ha) on plot {plot.plot_code}",
    )
    db.commit()
    db.refresh(cycle)
    return cycle
