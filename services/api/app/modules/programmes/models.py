from datetime import datetime, timezone
from sqlalchemy import DateTime, Float, ForeignKey, JSON, String
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base


class AgriculturalProgramme(Base):
    __tablename__ = "agricultural_programmes"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    programme_code: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(140))
    season: Mapped[str] = mapped_column(String(40), index=True)
    sponsor: Mapped[str] = mapped_column(String(120))
    hub_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("agro_hubs.id"), nullable=True)
    target_crops: Mapped[list[str]] = mapped_column(JSON, default=list)
    input_package_summary: Mapped[str] = mapped_column(String(500), default="")
    expected_offtake_price_per_kg_ngn: Mapped[float | None] = mapped_column(Float, nullable=True)
    status: Mapped[str] = mapped_column(String(24), default="Active", index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )


class ProgrammeEnrollment(Base):
    __tablename__ = "programme_enrollments"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    programme_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("agricultural_programmes.id"), index=True
    )
    farmer_id: Mapped[str] = mapped_column(String(64), ForeignKey("farmers.id"), index=True)
    farmer_group_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("farmer_groups.id"), index=True
    )
    allocated_hectares: Mapped[float] = mapped_column(Float, default=0.0)
    input_credit_ngn: Mapped[float] = mapped_column(Float, default=0.0)
    status: Mapped[str] = mapped_column(String(32), default="Enrolled")
    enrolled_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
