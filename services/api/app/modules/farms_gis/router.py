import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.audit import record_audit_event
from app.core.database import get_db
from app.core.geo import (
    calculate_centroid,
    calculate_polygon_area_hectares,
    calculate_polygon_perimeter_meters,
    to_wkt_polygon,
)
from app.core.security import AuthenticatedActor, require_permission
from app.modules.farmers.models import Farmer
from app.modules.farms_gis.models import FarmPlot
from app.modules.orgs_hubs.router import resolve_hub_for_lga

router = APIRouter(prefix="/farms", tags=["Farm Management & GIS"])


class LatLngPoint(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)


class FarmPlotOut(BaseModel):
    id: str
    plot_code: str
    farmer_id: str
    location_name: str
    lga: str
    hub_id: str
    latitude: float
    longitude: float
    area_hectares: float
    perimeter_meters: int
    gps_verified: bool
    crop_types: list[str]
    soil_type: str
    irrigation_type: str
    status: str
    boundary_polygon: list[dict[str, float]]
    boundary_wkt: str
    health_score: int | None
    mapped_by: str
    mapped_at: datetime
    updated_at: datetime
    version: int

    model_config = {"from_attributes": True}


class FarmPlotCreate(BaseModel):
    id: str | None = None
    plot_code: str = Field(min_length=3, max_length=32)
    farmer_id: str
    location_name: str = Field(min_length=2, max_length=120)
    lga: str | None = None
    crop_types: list[str] = Field(min_length=1)
    soil_type: str = "Loam"
    irrigation_type: str = "Rain-fed"
    status: str = Field(default="Active", pattern="^(Active|Fallow|Harvested|Inspection Due)$")
    boundary_polygon: list[LatLngPoint] = Field(min_length=3)
    gps_verified: bool = True


class FarmPlotUpdate(BaseModel):
    location_name: str | None = None
    crop_types: list[str] | None = None
    soil_type: str | None = None
    irrigation_type: str | None = None
    status: str | None = None
    boundary_polygon: list[LatLngPoint] | None = None
    health_score: int | None = None
    base_version: int = Field(ge=1)


def sync_farmer_plot_aggregates(db: Session, farmer: Farmer) -> None:
    owner_plots = db.query(FarmPlot).filter(FarmPlot.farmer_id == farmer.id).all()
    total_ha = sum(p.area_hectares for p in owner_plots)
    merged_crops = list(dict.fromkeys([*(farmer.crops or []), *(c for p in owner_plots for c in (p.crop_types or []))]))
    farmer.farm_size_estimate_ha = round(total_ha, 2)
    if merged_crops:
        farmer.crops = merged_crops
        farmer.primary_crop = merged_crops[0]
    farmer.updated_at = datetime.now(timezone.utc)


@router.get("", response_model=list[FarmPlotOut])
def list_farm_plots(
    farmer_id: str | None = None,
    hub_id: str | None = None,
    status: str | None = None,
    _actor: AuthenticatedActor = Depends(require_permission("farms:read")),
    db: Session = Depends(get_db),
):
    q = db.query(FarmPlot)
    if farmer_id:
        q = q.filter(FarmPlot.farmer_id == farmer_id)
    if hub_id:
        q = q.filter(FarmPlot.hub_id == hub_id)
    if status:
        q = q.filter(FarmPlot.status == status)
    return q.order_by(FarmPlot.mapped_at.desc()).all()


@router.post("", response_model=FarmPlotOut, status_code=201)
def create_farm_plot(
    payload: FarmPlotCreate,
    actor: AuthenticatedActor = Depends(require_permission("farms:create")),
    db: Session = Depends(get_db),
):
    farmer = db.query(Farmer).filter(Farmer.id == payload.farmer_id).first()
    if not farmer:
        raise HTTPException(status_code=422, detail="Owner farmer does not exist.")

    lga = payload.lga or farmer.lga
    hub = resolve_hub_for_lga(db, lga)
    if not hub:
        raise HTTPException(status_code=422, detail=f"No AgroHub governs LGA '{lga}'.")

    coords = [{"lat": pt.lat, "lng": pt.lng} for pt in payload.boundary_polygon]
    area_ha = calculate_polygon_area_hectares(coords)
    perimeter_m = calculate_polygon_perimeter_meters(coords)
    centroid_lat, centroid_lng = calculate_centroid(coords)
    wkt = to_wkt_polygon(coords)

    plot = FarmPlot(
        id=payload.id or str(uuid.uuid4()),
        plot_code=payload.plot_code,
        farmer_id=farmer.id,
        location_name=payload.location_name,
        lga=lga,
        hub_id=hub.id,
        latitude=centroid_lat,
        longitude=centroid_lng,
        area_hectares=area_ha,
        perimeter_meters=perimeter_m,
        gps_verified=payload.gps_verified,
        crop_types=payload.crop_types,
        soil_type=payload.soil_type,
        irrigation_type=payload.irrigation_type,
        status=payload.status,
        boundary_polygon=coords,
        boundary_wkt=wkt,
        health_score=85,
        mapped_by=actor.user_id,
        version=1,
    )
    db.add(plot)
    db.flush()
    sync_farmer_plot_aggregates(db, farmer)

    record_audit_event(
        db,
        actor_uid=actor.user_id,
        actor_name=actor.display_name,
        actor_role=actor.role,
        action="FARM_PLOT_GPS_MAPPED",
        target_entity="FarmPlot",
        target_id=plot.id,
        description=f"Mapped {plot.plot_code} ({area_ha} Ha, {perimeter_m}m) for farmer {farmer.full_name}",
    )
    db.commit()
    db.refresh(plot)
    return plot


@router.patch("/{plot_id}", response_model=FarmPlotOut)
def update_farm_plot(
    plot_id: str,
    payload: FarmPlotUpdate,
    actor: AuthenticatedActor = Depends(require_permission("farms:update")),
    db: Session = Depends(get_db),
):
    plot = db.query(FarmPlot).filter(FarmPlot.id == plot_id).first()
    if not plot:
        raise HTTPException(status_code=404, detail="Farm plot not found.")

    if payload.base_version != plot.version:
        raise HTTPException(
            status_code=409,
            detail=f"Version conflict on FarmPlot '{plot.plot_code}': server is v{plot.version}, client sent base v{payload.base_version}.",
        )

    if payload.location_name is not None:
        plot.location_name = payload.location_name
    if payload.crop_types is not None and len(payload.crop_types) > 0:
        plot.crop_types = payload.crop_types
    if payload.soil_type is not None:
        plot.soil_type = payload.soil_type
    if payload.irrigation_type is not None:
        plot.irrigation_type = payload.irrigation_type
    if payload.status is not None:
        plot.status = payload.status
    if payload.health_score is not None:
        plot.health_score = payload.health_score
    if payload.boundary_polygon is not None and len(payload.boundary_polygon) >= 3:
        coords = [{"lat": pt.lat, "lng": pt.lng} for pt in payload.boundary_polygon]
        plot.boundary_polygon = coords
        plot.boundary_wkt = to_wkt_polygon(coords)
        plot.area_hectares = calculate_polygon_area_hectares(coords)
        plot.perimeter_meters = calculate_polygon_perimeter_meters(coords)
        plot.latitude, plot.longitude = calculate_centroid(coords)

    plot.version += 1
    plot.updated_at = datetime.now(timezone.utc)
    farmer = db.query(Farmer).filter(Farmer.id == plot.farmer_id).first()
    if farmer:
        sync_farmer_plot_aggregates(db, farmer)

    record_audit_event(
        db,
        actor_uid=actor.user_id,
        actor_name=actor.display_name,
        actor_role=actor.role,
        action="FARM_PLOT_UPDATED",
        target_entity="FarmPlot",
        target_id=plot.id,
        description=f"Updated farm plot {plot.plot_code} to v{plot.version}",
    )
    db.commit()
    db.refresh(plot)
    return plot
