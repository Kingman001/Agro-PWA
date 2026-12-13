from datetime import datetime
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import AuthenticatedActor, require_permission
from app.modules.farmers.models import Farmer
from app.modules.farms_gis.models import FarmPlot
from app.modules.field_ops.models import FieldMonitoringLog
from app.modules.orgs_hubs.models import AgroHub
from app.modules.reporting_audit.models import AuditLog

router = APIRouter(prefix="/reports", tags=["Reporting & Audit"])


class AuditLogOut(BaseModel):
    id: str
    timestamp: datetime
    actor_uid: str
    actor_name: str
    actor_role: str
    action: str
    target_entity: str
    target_id: str
    description: str

    model_config = {"from_attributes": True}


@router.get("/audit-logs", response_model=list[AuditLogOut])
def list_audit_logs(
    limit: int = 100,
    _actor: AuthenticatedActor = Depends(require_permission("audit:read")),
    db: Session = Depends(get_db),
):
    return db.query(AuditLog).order_by(AuditLog.timestamp.desc()).limit(min(limit, 500)).all()


@router.get("/hub-summary")
def get_hub_operations_summary(
    _actor: AuthenticatedActor = Depends(require_permission("reports:read")),
    db: Session = Depends(get_db),
):
    hubs = db.query(AgroHub).all()
    farmers = db.query(Farmer).all()
    plots = db.query(FarmPlot).all()
    logs = db.query(FieldMonitoringLog).all()

    summary = []
    for hub in hubs:
        hub_farmers = [f for f in farmers if f.hub_id == hub.id]
        hub_plots = [p for p in plots if p.hub_id == hub.id]
        hub_plot_ids = {p.id for p in hub_plots}
        hub_logs = [l for l in logs if l.farm_plot_id in hub_plot_ids]
        summary.append(
            {
                "hub_id": hub.id,
                "hub_code": hub.hub_code,
                "hub_name": hub.name,
                "managed_lgas": hub.managed_lgas,
                "farmer_count": len(hub_farmers),
                "active_farmer_count": sum(1 for f in hub_farmers if f.status == "Active"),
                "plot_count": len(hub_plots),
                "mapped_hectares": round(sum(p.area_hectares for p in hub_plots), 2),
                "monitoring_visits": len(hub_logs),
                "action_required_alerts": sum(1 for l in hub_logs if l.status == "Action Required"),
            }
        )
    return summary
