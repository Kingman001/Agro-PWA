import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.audit import record_audit_event
from app.core.database import get_db
from app.core.security import AuthenticatedActor, require_permission
from app.modules.farms_gis.models import FarmPlot
from app.modules.field_ops.models import CallLog, FieldMonitoringLog

router = APIRouter(prefix="/monitoring", tags=["Field Operations"])


class MonitoringLogOut(BaseModel):
    id: str
    log_number: str
    farm_plot_id: str
    farmer_id: str
    officer_id: str
    officer_name: str
    visit_date: str
    crop_stage: str
    pest_severity: str
    pest_names: list[str]
    weed_pressure: str
    soil_moisture: str
    estimated_yield_bags: int
    issues_detected: str
    recommendations: str
    latitude: float
    longitude: float
    gps_accuracy_meters: float | None
    photo_media_id: str | None
    status: str
    reviewed_by: str | None
    reviewed_at: datetime | None

    model_config = {"from_attributes": True}


class MonitoringLogCreate(BaseModel):
    id: str | None = None
    log_number: str = Field(min_length=3, max_length=32)
    farm_plot_id: str
    visit_date: str
    crop_stage: str
    pest_severity: str = Field(pattern="^(None|Low|Moderate|Severe)$")
    pest_names: list[str] = []
    weed_pressure: str = Field(pattern="^(Clean|Moderate|Heavy)$")
    soil_moisture: str = Field(pattern="^(Adequate|Dry|Waterlogged)$")
    estimated_yield_bags: int = Field(ge=0)
    issues_detected: str = ""
    recommendations: str = ""
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    gps_accuracy_meters: float | None = None
    photo_media_id: str | None = None


class MonitoringReviewUpdate(BaseModel):
    status: str = Field(pattern="^(Submitted|Reviewed|Action Required)$")
    recommendations: str | None = None


class CallLogCreate(BaseModel):
    recipient_name: str
    recipient_role: str
    phone: str
    farmer_id: str | None = None
    notes: str = ""


@router.get("", response_model=list[MonitoringLogOut])
def list_monitoring_logs(
    farm_plot_id: str | None = None,
    farmer_id: str | None = None,
    status: str | None = None,
    _actor: AuthenticatedActor = Depends(require_permission("monitoring:read")),
    db: Session = Depends(get_db),
):
    q = db.query(FieldMonitoringLog)
    if farm_plot_id:
        q = q.filter(FieldMonitoringLog.farm_plot_id == farm_plot_id)
    if farmer_id:
        q = q.filter(FieldMonitoringLog.farmer_id == farmer_id)
    if status:
        q = q.filter(FieldMonitoringLog.status == status)
    return q.order_by(FieldMonitoringLog.visit_date.desc()).all()


@router.post("", response_model=MonitoringLogOut, status_code=201)
def submit_monitoring_log(
    payload: MonitoringLogCreate,
    actor: AuthenticatedActor = Depends(require_permission("monitoring:create")),
    db: Session = Depends(get_db),
):
    plot = db.query(FarmPlot).filter(FarmPlot.id == payload.farm_plot_id).first()
    if not plot:
        raise HTTPException(status_code=422, detail="Referenced farm plot does not exist.")

    status_val = "Action Required" if payload.pest_severity == "Severe" else "Submitted"
    log = FieldMonitoringLog(
        id=payload.id or str(uuid.uuid4()),
        log_number=payload.log_number,
        farm_plot_id=plot.id,
        farmer_id=plot.farmer_id,
        officer_id=actor.user_id,
        officer_name=actor.display_name,
        visit_date=payload.visit_date,
        crop_stage=payload.crop_stage,
        pest_severity=payload.pest_severity,
        pest_names=payload.pest_names,
        weed_pressure=payload.weed_pressure,
        soil_moisture=payload.soil_moisture,
        estimated_yield_bags=payload.estimated_yield_bags,
        issues_detected=payload.issues_detected,
        recommendations=payload.recommendations,
        latitude=payload.latitude,
        longitude=payload.longitude,
        gps_accuracy_meters=payload.gps_accuracy_meters,
        photo_media_id=payload.photo_media_id,
        status=status_val,
    )
    db.add(log)
    record_audit_event(
        db,
        actor_uid=actor.user_id,
        actor_name=actor.display_name,
        actor_role=actor.role,
        action="INSPECTION_LOGGED",
        target_entity="FieldMonitoringLog",
        target_id=log.id,
        description=f"Submitted field visit {log.log_number} for plot {plot.plot_code} (pest: {log.pest_severity})",
    )
    db.commit()
    db.refresh(log)
    return log


@router.patch("/{log_id}/review", response_model=MonitoringLogOut)
def review_monitoring_log(
    log_id: str,
    payload: MonitoringReviewUpdate,
    actor: AuthenticatedActor = Depends(require_permission("monitoring:review")),
    db: Session = Depends(get_db),
):
    log = db.query(FieldMonitoringLog).filter(FieldMonitoringLog.id == log_id).first()
    if not log:
        raise HTTPException(status_code=404, detail="Monitoring log not found.")
    log.status = payload.status
    if payload.recommendations is not None:
        log.recommendations = payload.recommendations
    log.reviewed_by = actor.display_name
    log.reviewed_at = datetime.now(timezone.utc)
    record_audit_event(
        db,
        actor_uid=actor.user_id,
        actor_name=actor.display_name,
        actor_role=actor.role,
        action="INSPECTION_REVIEWED",
        target_entity="FieldMonitoringLog",
        target_id=log.id,
        description=f"Supervisor set status to {log.status}",
    )
    db.commit()
    db.refresh(log)
    return log


@router.post("/calls", status_code=201)
def record_call_event(
    payload: CallLogCreate,
    actor: AuthenticatedActor = Depends(require_permission("calls:initiate")),
    db: Session = Depends(get_db),
):
    call = CallLog(
        id=str(uuid.uuid4()),
        actor_user_id=actor.user_id,
        recipient_name=payload.recipient_name,
        recipient_role=payload.recipient_role,
        phone=payload.phone,
        farmer_id=payload.farmer_id,
        notes=payload.notes,
    )
    db.add(call)
    record_audit_event(
        db,
        actor_uid=actor.user_id,
        actor_name=actor.display_name,
        actor_role=actor.role,
        action="CALL_INITIATED",
        target_entity=payload.recipient_role,
        target_id=payload.farmer_id or payload.phone,
        description=f"Call initiated to {payload.recipient_name} ({payload.phone}): {payload.notes}",
    )
    db.commit()
    return {"id": call.id, "logged": True}
