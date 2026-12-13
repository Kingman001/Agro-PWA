from datetime import datetime, timezone
from sqlalchemy import DateTime, Integer, JSON, String
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base


class SyncIdempotencyLog(Base):
    __tablename__ = "sync_idempotency_logs"

    mutation_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    entity_type: Mapped[str] = mapped_column(String(40))
    entity_id: Mapped[str] = mapped_column(String(64))
    actor_user_id: Mapped[str] = mapped_column(String(64))
    result_status: Mapped[str] = mapped_column(String(32))  # applied | conflict | duplicate
    conflict_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    processed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )


class SyncConflict(Base):
    __tablename__ = "sync_conflicts"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    entity_type: Mapped[str] = mapped_column(String(32), index=True)  # farmer | farm_plot
    entity_id: Mapped[str] = mapped_column(String(64), index=True)
    entity_label: Mapped[str] = mapped_column(String(160))
    hub_id: Mapped[str] = mapped_column(String(64), index=True)
    lga: Mapped[str] = mapped_column(String(80))
    submitted_by_user_id: Mapped[str] = mapped_column(String(64))
    submitted_by_name: Mapped[str] = mapped_column(String(120))
    submitted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
    server_version: Mapped[int] = mapped_column(Integer)
    client_base_version: Mapped[int] = mapped_column(Integer)
    server_snapshot: Mapped[dict] = mapped_column(JSON)
    client_snapshot: Mapped[dict] = mapped_column(JSON)
    conflicting_fields: Mapped[list[str]] = mapped_column(JSON, default=list)
    status: Mapped[str] = mapped_column(
        String(40), default="PENDING_SUPERVISOR_REVIEW", index=True
    )
    resolution_notes: Mapped[str | None] = mapped_column(String(500), nullable=True)
    resolved_by_user_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    resolved_by_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
