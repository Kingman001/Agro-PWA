from datetime import datetime, timezone
from sqlalchemy import DateTime, Float, ForeignKey, Integer, JSON, String
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base


class FieldMonitoringLog(Base):
    __tablename__ = "field_monitoring_logs"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    log_number: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    farm_plot_id: Mapped[str] = mapped_column(String(64), ForeignKey("farm_plots.id"), index=True)
    farmer_id: Mapped[str] = mapped_column(String(64), ForeignKey("farmers.id"), index=True)
    officer_id: Mapped[str] = mapped_column(String(64))
    officer_name: Mapped[str] = mapped_column(String(120))
    visit_date: Mapped[str] = mapped_column(String(20), index=True)
    crop_stage: Mapped[str] = mapped_column(String(80))
    pest_severity: Mapped[str] = mapped_column(String(24), index=True)
    pest_names: Mapped[list[str]] = mapped_column(JSON, default=list)
    weed_pressure: Mapped[str] = mapped_column(String(24))
    soil_moisture: Mapped[str] = mapped_column(String(24))
    estimated_yield_bags: Mapped[int] = mapped_column(Integer, default=0)
    issues_detected: Mapped[str] = mapped_column(String(1000), default="")
    recommendations: Mapped[str] = mapped_column(String(1000), default="")
    latitude: Mapped[float] = mapped_column(Float)
    longitude: Mapped[float] = mapped_column(Float)
    gps_accuracy_meters: Mapped[float | None] = mapped_column(Float, nullable=True)
    photo_media_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="Submitted", index=True)
    reviewed_by: Mapped[str | None] = mapped_column(String(120), nullable=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )


class CallLog(Base):
    __tablename__ = "call_logs"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    actor_user_id: Mapped[str] = mapped_column(String(64), index=True)
    recipient_name: Mapped[str] = mapped_column(String(120))
    recipient_role: Mapped[str] = mapped_column(String(40))
    phone: Mapped[str] = mapped_column(String(24))
    farmer_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    notes: Mapped[str] = mapped_column(String(500), default="")
    initiated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
