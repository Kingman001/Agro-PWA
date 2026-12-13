import uuid
from datetime import datetime, timezone
from typing import Any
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
from app.modules.farmers.router import validate_and_resolve_farmer_org
from app.modules.farms_gis.models import FarmPlot
from app.modules.farms_gis.router import sync_farmer_plot_aggregates
from app.modules.field_ops.models import FieldMonitoringLog
from app.modules.orgs_hubs.models import AgroHub, FarmerGroup
from app.modules.orgs_hubs.router import resolve_hub_for_lga
from app.modules.sync.models import SyncConflict, SyncIdempotencyLog

router = APIRouter(prefix="/sync", tags=["Offline Sync & Supervisor Conflict Queue"])


class SyncMutationItem(BaseModel):
    mutation_id: str = Field(min_length=8, max_length=128)
    entity_type: str = Field(pattern="^(farmer|farm_plot|monitoring_log)$")
    operation: str = Field(pattern="^(CREATE|UPDATE)$")
    entity_id: str
    base_version: int = Field(ge=0, default=0)
    payload: dict[str, Any]


class SyncPushRequest(BaseModel):
    device_id: str
    mutations: list[SyncMutationItem]


class SyncMutationResult(BaseModel):
    mutation_id: str
    entity_type: str
    entity_id: str
    status: str  # applied | conflict | duplicate | rejected
    server_version: int | None = None
    conflict_id: str | None = None
    message: str | None = None


class SyncPushResponse(BaseModel):
    processed_at: datetime
    results: list[SyncMutationResult]


class SyncConflictOut(BaseModel):
    id: str
    entity_type: str
    entity_id: str
    entity_label: str
    hub_id: str
    lga: str
    submitted_by_user_id: str
    submitted_by_name: str
    submitted_at: datetime
    server_version: int
    client_base_version: int
    server_snapshot: dict[str, Any]
    client_snapshot: dict[str, Any]
    conflicting_fields: list[str]
    status: str
    resolution_notes: str | None
    resolved_by_name: str | None
    resolved_at: datetime | None

    model_config = {"from_attributes": True}


class ConflictResolutionRequest(BaseModel):
    decision: str = Field(pattern="^(KEEP_SERVER|ACCEPT_CLIENT|MERGE)$")
    merged_fields: dict[str, Any] | None = None
    resolution_notes: str = Field(min_length=3, max_length=500)


def _farmer_snapshot(f: Farmer) -> dict[str, Any]:
    return {
        "id": f.id,
        "registration_number": f.registration_number,
        "full_name": f.full_name,
        "national_id": f.national_id,
        "phone": f.phone,
        "gender": f.gender,
        "date_of_birth": f.date_of_birth,
        "community": f.community,
        "lga": f.lga,
        "hub_id": f.hub_id,
        "farmer_group_id": f.farmer_group_id,
        "cooperative": f.cooperative,
        "crops": f.crops,
        "primary_crop": f.primary_crop,
        "farm_size_estimate_ha": f.farm_size_estimate_ha,
        "status": f.status,
        "version": f.version,
    }


def _plot_snapshot(p: FarmPlot) -> dict[str, Any]:
    return {
        "id": p.id,
        "plot_code": p.plot_code,
        "farmer_id": p.farmer_id,
        "location_name": p.location_name,
        "lga": p.lga,
        "hub_id": p.hub_id,
        "latitude": p.latitude,
        "longitude": p.longitude,
        "area_hectares": p.area_hectares,
        "perimeter_meters": p.perimeter_meters,
        "crop_types": p.crop_types,
        "soil_type": p.soil_type,
        "irrigation_type": p.irrigation_type,
        "status": p.status,
        "boundary_polygon": p.boundary_polygon,
        "version": p.version,
    }


def _apply_farmer_fields(db: Session, farmer: Farmer, fields: dict[str, Any]) -> None:
    target_lga = fields.get("lga", farmer.lga)
    target_group_id = fields.get("farmer_group_id", farmer.farmer_group_id)
    if target_lga != farmer.lga or target_group_id != farmer.farmer_group_id:
        hub, group = validate_and_resolve_farmer_org(db, target_lga, target_group_id)
        farmer.lga = target_lga
        farmer.hub_id = hub.id
        farmer.farmer_group_id = group.id

    for attr in ("full_name", "national_id", "phone", "gender", "date_of_birth", "community", "cooperative", "status"):
        if attr in fields and fields[attr] is not None:
            setattr(farmer, attr, fields[attr])
    if "crops" in fields and isinstance(fields["crops"], list) and len(fields["crops"]) > 0:
        farmer.crops = fields["crops"]
        farmer.primary_crop = fields["crops"][0]
    if "farm_size_estimate_ha" in fields and fields["farm_size_estimate_ha"] is not None:
        farmer.farm_size_estimate_ha = float(fields["farm_size_estimate_ha"])
    farmer.version += 1
    farmer.updated_at = datetime.now(timezone.utc)


def _apply_plot_fields(db: Session, plot: FarmPlot, fields: dict[str, Any]) -> None:
    for attr in ("location_name", "soil_type", "irrigation_type", "status"):
        if attr in fields and fields[attr] is not None:
            setattr(plot, attr, fields[attr])
    if "crop_types" in fields and isinstance(fields["crop_types"], list) and len(fields["crop_types"]) > 0:
        plot.crop_types = fields["crop_types"]
    if "boundary_polygon" in fields and isinstance(fields["boundary_polygon"], list) and len(fields["boundary_polygon"]) >= 3:
        coords = [{"lat": float(pt["lat"]), "lng": float(pt["lng"])} for pt in fields["boundary_polygon"]]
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


@router.post("/push", response_model=SyncPushResponse)
def push_offline_mutations(
    request: SyncPushRequest,
    actor: AuthenticatedActor = Depends(require_permission("sync:write")),
    db: Session = Depends(get_db),
):
    results: list[SyncMutationResult] = []

    for item in request.mutations:
        prior = (
            db.query(SyncIdempotencyLog)
            .filter(SyncIdempotencyLog.mutation_id == item.mutation_id)
            .first()
        )
        if prior:
            results.append(
                SyncMutationResult(
                    mutation_id=item.mutation_id,
                    entity_type=item.entity_type,
                    entity_id=item.entity_id,
                    status="duplicate",
                    conflict_id=prior.conflict_id,
                    message="Already processed idempotently.",
                )
            )
            continue

        if item.entity_type == "farmer":
            p = item.payload
            existing = db.query(Farmer).filter(Farmer.id == item.entity_id).first()
            if item.operation == "CREATE" and not existing:
                hub, group = validate_and_resolve_farmer_org(db, p["lga"], p["farmer_group_id"])
                crops = p.get("crops") or ["Cocoa"]
                farmer = Farmer(
                    id=item.entity_id,
                    registration_number=p["registration_number"],
                    full_name=p["full_name"],
                    national_id=p.get("national_id", ""),
                    phone=p["phone"],
                    gender=p.get("gender", "Male"),
                    date_of_birth=p.get("date_of_birth", "1985-01-01"),
                    community=p["community"],
                    lga=p["lga"],
                    hub_id=hub.id,
                    farmer_group_id=group.id,
                    cooperative=p.get("cooperative") or group.cooperative or group.name,
                    crops=crops,
                    primary_crop=crops[0],
                    farm_size_estimate_ha=float(p.get("farm_size_estimate_ha", 0.0)),
                    status=p.get("status", "Pending Verification"),
                    gps_latitude=p.get("gps_latitude"),
                    gps_longitude=p.get("gps_longitude"),
                    gps_accuracy_meters=p.get("gps_accuracy_meters"),
                    registered_by=actor.user_id,
                    version=1,
                )
                db.add(farmer)
                db.add(
                    SyncIdempotencyLog(
                        mutation_id=item.mutation_id,
                        entity_type="farmer",
                        entity_id=farmer.id,
                        actor_user_id=actor.user_id,
                        result_status="applied",
                    )
                )
                record_audit_event(
                    db,
                    actor_uid=actor.user_id,
                    actor_name=actor.display_name,
                    actor_role=actor.role,
                    action="SYNC_FARMER_CREATED",
                    target_entity="Farmer",
                    target_id=farmer.id,
                    description=f"Synced offline registration for {farmer.full_name} ({farmer.registration_number})",
                )
                results.append(
                    SyncMutationResult(
                        mutation_id=item.mutation_id,
                        entity_type="farmer",
                        entity_id=farmer.id,
                        status="applied",
                        server_version=1,
                    )
                )
                continue

            if existing:
                if item.base_version == existing.version:
                    _apply_farmer_fields(db, existing, p)
                    db.add(
                        SyncIdempotencyLog(
                            mutation_id=item.mutation_id,
                            entity_type="farmer",
                            entity_id=existing.id,
                            actor_user_id=actor.user_id,
                            result_status="applied",
                        )
                    )
                    results.append(
                        SyncMutationResult(
                            mutation_id=item.mutation_id,
                            entity_type="farmer",
                            entity_id=existing.id,
                            status="applied",
                            server_version=existing.version,
                        )
                    )
                else:
                    # Server-Wins + Supervisor Conflict Queue
                    server_snap = _farmer_snapshot(existing)
                    diff_fields = [
                        k for k, v in p.items() if k in server_snap and server_snap[k] != v
                    ]
                    conflict_id = str(uuid.uuid4())
                    conflict = SyncConflict(
                        id=conflict_id,
                        entity_type="farmer",
                        entity_id=existing.id,
                        entity_label=f"{existing.full_name} ({existing.registration_number})",
                        hub_id=existing.hub_id,
                        lga=existing.lga,
                        submitted_by_user_id=actor.user_id,
                        submitted_by_name=actor.display_name,
                        server_version=existing.version,
                        client_base_version=item.base_version,
                        server_snapshot=server_snap,
                        client_snapshot=p,
                        conflicting_fields=diff_fields or ["version"],
                        status="PENDING_SUPERVISOR_REVIEW",
                    )
                    db.add(conflict)
                    db.add(
                        SyncIdempotencyLog(
                            mutation_id=item.mutation_id,
                            entity_type="farmer",
                            entity_id=existing.id,
                            actor_user_id=actor.user_id,
                            result_status="conflict",
                            conflict_id=conflict_id,
                        )
                    )
                    record_audit_event(
                        db,
                        actor_uid=actor.user_id,
                        actor_name=actor.display_name,
                        actor_role=actor.role,
                        action="SYNC_CONFLICT_QUEUED",
                        target_entity="Farmer",
                        target_id=existing.id,
                        description=f"Queued conflict {conflict_id} (server v{existing.version} vs client base v{item.base_version})",
                    )
                    results.append(
                        SyncMutationResult(
                            mutation_id=item.mutation_id,
                            entity_type="farmer",
                            entity_id=existing.id,
                            status="conflict",
                            server_version=existing.version,
                            conflict_id=conflict_id,
                            message="Server record retained; queued for supervisor conflict review.",
                        )
                    )
                continue

        elif item.entity_type == "farm_plot":
            p = item.payload
            existing_plot = db.query(FarmPlot).filter(FarmPlot.id == item.entity_id).first()
            if item.operation == "CREATE" and not existing_plot:
                farmer = db.query(Farmer).filter(Farmer.id == p["farmer_id"]).first()
                if not farmer:
                    results.append(
                        SyncMutationResult(
                            mutation_id=item.mutation_id,
                            entity_type="farm_plot",
                            entity_id=item.entity_id,
                            status="rejected",
                            message="Owner farmer not found.",
                        )
                    )
                    continue
                lga = p.get("lga") or farmer.lga
                hub = resolve_hub_for_lga(db, lga)
                if not hub:
                    results.append(
                        SyncMutationResult(
                            mutation_id=item.mutation_id,
                            entity_type="farm_plot",
                            entity_id=item.entity_id,
                            status="rejected",
                            message=f"No AgroHub manages LGA '{lga}'.",
                        )
                    )
                    continue
                coords = p["boundary_polygon"]
                c_lat, c_lng = calculate_centroid(coords)
                plot = FarmPlot(
                    id=item.entity_id,
                    plot_code=p["plot_code"],
                    farmer_id=farmer.id,
                    location_name=p["location_name"],
                    lga=lga,
                    hub_id=hub.id,
                    latitude=c_lat,
                    longitude=c_lng,
                    area_hectares=calculate_polygon_area_hectares(coords),
                    perimeter_meters=calculate_polygon_perimeter_meters(coords),
                    gps_verified=bool(p.get("gps_verified", True)),
                    crop_types=p.get("crop_types") or farmer.crops,
                    soil_type=p.get("soil_type", "Loam"),
                    irrigation_type=p.get("irrigation_type", "Rain-fed"),
                    status=p.get("status", "Active"),
                    boundary_polygon=coords,
                    boundary_wkt=to_wkt_polygon(coords),
                    health_score=85,
                    mapped_by=actor.user_id,
                    version=1,
                )
                db.add(plot)
                db.flush()
                sync_farmer_plot_aggregates(db, farmer)
                db.add(
                    SyncIdempotencyLog(
                        mutation_id=item.mutation_id,
                        entity_type="farm_plot",
                        entity_id=plot.id,
                        actor_user_id=actor.user_id,
                        result_status="applied",
                    )
                )
                results.append(
                    SyncMutationResult(
                        mutation_id=item.mutation_id,
                        entity_type="farm_plot",
                        entity_id=plot.id,
                        status="applied",
                        server_version=1,
                    )
                )
                continue

            if existing_plot:
                if item.base_version == existing_plot.version:
                    _apply_plot_fields(db, existing_plot, p)
                    db.add(
                        SyncIdempotencyLog(
                            mutation_id=item.mutation_id,
                            entity_type="farm_plot",
                            entity_id=existing_plot.id,
                            actor_user_id=actor.user_id,
                            result_status="applied",
                        )
                    )
                    results.append(
                        SyncMutationResult(
                            mutation_id=item.mutation_id,
                            entity_type="farm_plot",
                            entity_id=existing_plot.id,
                            status="applied",
                            server_version=existing_plot.version,
                        )
                    )
                else:
                    server_snap = _plot_snapshot(existing_plot)
                    diff_fields = [
                        k for k, v in p.items() if k in server_snap and server_snap[k] != v
                    ]
                    conflict_id = str(uuid.uuid4())
                    conflict = SyncConflict(
                        id=conflict_id,
                        entity_type="farm_plot",
                        entity_id=existing_plot.id,
                        entity_label=f"{existing_plot.plot_code} — {existing_plot.location_name}",
                        hub_id=existing_plot.hub_id,
                        lga=existing_plot.lga,
                        submitted_by_user_id=actor.user_id,
                        submitted_by_name=actor.display_name,
                        server_version=existing_plot.version,
                        client_base_version=item.base_version,
                        server_snapshot=server_snap,
                        client_snapshot=p,
                        conflicting_fields=diff_fields or ["version"],
                        status="PENDING_SUPERVISOR_REVIEW",
                    )
                    db.add(conflict)
                    db.add(
                        SyncIdempotencyLog(
                            mutation_id=item.mutation_id,
                            entity_type="farm_plot",
                            entity_id=existing_plot.id,
                            actor_user_id=actor.user_id,
                            result_status="conflict",
                            conflict_id=conflict_id,
                        )
                    )
                    record_audit_event(
                        db,
                        actor_uid=actor.user_id,
                        actor_name=actor.display_name,
                        actor_role=actor.role,
                        action="SYNC_CONFLICT_QUEUED",
                        target_entity="FarmPlot",
                        target_id=existing_plot.id,
                        description=f"Queued farm plot conflict {conflict_id} (server v{existing_plot.version} vs client base v{item.base_version})",
                    )
                    results.append(
                        SyncMutationResult(
                            mutation_id=item.mutation_id,
                            entity_type="farm_plot",
                            entity_id=existing_plot.id,
                            status="conflict",
                            server_version=existing_plot.version,
                            conflict_id=conflict_id,
                            message="Server farm record retained; queued for supervisor conflict review.",
                        )
                    )
                continue

        elif item.entity_type == "monitoring_log":
            p = item.payload
            plot = db.query(FarmPlot).filter(FarmPlot.id == p["farm_plot_id"]).first()
            if not plot:
                results.append(
                    SyncMutationResult(
                        mutation_id=item.mutation_id,
                        entity_type="monitoring_log",
                        entity_id=item.entity_id,
                        status="rejected",
                        message="Farm plot not found.",
                    )
                )
                continue
            existing_log = (
                db.query(FieldMonitoringLog).filter(FieldMonitoringLog.id == item.entity_id).first()
            )
            if not existing_log:
                log = FieldMonitoringLog(
                    id=item.entity_id,
                    log_number=p["log_number"],
                    farm_plot_id=plot.id,
                    farmer_id=plot.farmer_id,
                    officer_id=actor.user_id,
                    officer_name=actor.display_name,
                    visit_date=p["visit_date"],
                    crop_stage=p["crop_stage"],
                    pest_severity=p["pest_severity"],
                    pest_names=p.get("pest_names", []),
                    weed_pressure=p["weed_pressure"],
                    soil_moisture=p["soil_moisture"],
                    estimated_yield_bags=int(p.get("estimated_yield_bags", 0)),
                    issues_detected=p.get("issues_detected", ""),
                    recommendations=p.get("recommendations", ""),
                    latitude=float(p["latitude"]),
                    longitude=float(p["longitude"]),
                    gps_accuracy_meters=p.get("gps_accuracy_meters"),
                    photo_media_id=p.get("photo_media_id"),
                    status="Action Required" if p["pest_severity"] == "Severe" else "Submitted",
                )
                db.add(log)
            db.add(
                SyncIdempotencyLog(
                    mutation_id=item.mutation_id,
                    entity_type="monitoring_log",
                    entity_id=item.entity_id,
                    actor_user_id=actor.user_id,
                    result_status="applied",
                )
            )
            results.append(
                SyncMutationResult(
                    mutation_id=item.mutation_id,
                    entity_type="monitoring_log",
                    entity_id=item.entity_id,
                    status="applied",
                    server_version=1,
                )
            )

    db.commit()
    return SyncPushResponse(processed_at=datetime.now(timezone.utc), results=results)


@router.get("/pull")
def pull_delta_snapshot(
    since: str | None = None,
    _actor: AuthenticatedActor = Depends(require_permission("farmers:read")),
    db: Session = Depends(get_db),
):
    since_dt: datetime | None = None
    if since:
        try:
            since_dt = datetime.fromisoformat(since.replace("Z", "+00:00"))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Invalid ISO-8601 'since' timestamp.") from exc

    farmers_q = db.query(Farmer)
    plots_q = db.query(FarmPlot)
    if since_dt:
        farmers_q = farmers_q.filter(Farmer.updated_at >= since_dt)
        plots_q = plots_q.filter(FarmPlot.updated_at >= since_dt)

    return {
        "server_time": datetime.now(timezone.utc).isoformat(),
        "hubs": [
            {
                "id": h.id,
                "hub_code": h.hub_code,
                "name": h.name,
                "state": h.state,
                "managed_lgas": h.managed_lgas,
                "manager_name": h.manager_name,
                "manager_phone": h.manager_phone,
            }
            for h in db.query(AgroHub).all()
        ],
        "groups": [
            {
                "id": g.id,
                "group_code": g.group_code,
                "name": g.name,
                "lga": g.lga,
                "hub_id": g.hub_id,
                "group_head_name": g.group_head_name,
                "group_head_phone": g.group_head_phone,
                "cooperative": g.cooperative,
            }
            for g in db.query(FarmerGroup).all()
        ],
        "farmers": [_farmer_snapshot(f) for f in farmers_q.all()],
        "farm_plots": [_plot_snapshot(p) for p in plots_q.all()],
    }


@router.get("/conflicts", response_model=list[SyncConflictOut])
def list_sync_conflicts(
    status: str | None = None,
    entity_type: str | None = None,
    hub_id: str | None = None,
    _actor: AuthenticatedActor = Depends(require_permission("conflicts:review")),
    db: Session = Depends(get_db),
):
    q = db.query(SyncConflict)
    if status:
        q = q.filter(SyncConflict.status == status)
    if entity_type:
        q = q.filter(SyncConflict.entity_type == entity_type)
    if hub_id:
        q = q.filter(SyncConflict.hub_id == hub_id)
    return q.order_by(SyncConflict.submitted_at.desc()).all()


@router.post("/conflicts/{conflict_id}/resolve", response_model=SyncConflictOut)
def resolve_sync_conflict(
    conflict_id: str,
    payload: ConflictResolutionRequest,
    actor: AuthenticatedActor = Depends(require_permission("conflicts:resolve")),
    db: Session = Depends(get_db),
):
    conflict = db.query(SyncConflict).filter(SyncConflict.id == conflict_id).first()
    if not conflict:
        raise HTTPException(status_code=404, detail="Conflict record not found.")
    if conflict.status != "PENDING_SUPERVISOR_REVIEW":
        raise HTTPException(status_code=409, detail="This conflict has already been resolved.")

    if payload.decision == "KEEP_SERVER":
        conflict.status = "RESOLVED_KEEP_SERVER"
    elif payload.decision in ("ACCEPT_CLIENT", "MERGE"):
        chosen_fields = (
            conflict.client_snapshot
            if payload.decision == "ACCEPT_CLIENT"
            else (payload.merged_fields or {})
        )
        if not chosen_fields:
            raise HTTPException(status_code=422, detail="MERGE decision requires merged_fields.")

        if conflict.entity_type == "farmer":
            farmer = db.query(Farmer).filter(Farmer.id == conflict.entity_id).first()
            if not farmer:
                raise HTTPException(status_code=404, detail="Target farmer no longer exists.")
            _apply_farmer_fields(db, farmer, chosen_fields)
        elif conflict.entity_type == "farm_plot":
            plot = db.query(FarmPlot).filter(FarmPlot.id == conflict.entity_id).first()
            if not plot:
                raise HTTPException(status_code=404, detail="Target farm plot no longer exists.")
            _apply_plot_fields(db, plot, chosen_fields)

        conflict.status = (
            "RESOLVED_ACCEPT_CLIENT" if payload.decision == "ACCEPT_CLIENT" else "RESOLVED_MERGED"
        )

    conflict.resolution_notes = payload.resolution_notes
    conflict.resolved_by_user_id = actor.user_id
    conflict.resolved_by_name = actor.display_name
    conflict.resolved_at = datetime.now(timezone.utc)

    record_audit_event(
        db,
        actor_uid=actor.user_id,
        actor_name=actor.display_name,
        actor_role=actor.role,
        action="SYNC_CONFLICT_RESOLVED",
        target_entity=conflict.entity_type,
        target_id=conflict.entity_id,
        description=f"Supervisor resolved conflict {conflict.id} with decision {conflict.status}: {payload.resolution_notes}",
    )
    db.commit()
    db.refresh(conflict)
    return conflict
