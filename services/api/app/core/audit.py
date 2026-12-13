import uuid
from datetime import datetime, timezone
from sqlalchemy.orm import Session
from app.modules.reporting_audit.models import AuditLog


def record_audit_event(
    db: Session,
    *,
    actor_uid: str,
    actor_name: str,
    actor_role: str,
    action: str,
    target_entity: str,
    target_id: str,
    description: str,
) -> AuditLog:
    entry = AuditLog(
        id=str(uuid.uuid4()),
        timestamp=datetime.now(timezone.utc),
        actor_uid=actor_uid,
        actor_name=actor_name,
        actor_role=actor_role,
        action=action,
        target_entity=target_entity,
        target_id=target_id,
        description=description,
    )
    db.add(entry)
    return entry
