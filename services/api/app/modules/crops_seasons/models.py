from datetime import datetime, timezone
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base


class CropDefinition(Base):
    __tablename__ = "crop_definitions"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    crop_code: Mapped[str] = mapped_column(String(24), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(80), unique=True)
    category: Mapped[str] = mapped_column(String(40))
    expected_cycle_days: Mapped[int] = mapped_column(Integer)
    standard_yield_kg_per_ha: Mapped[float] = mapped_column(Float)
    active: Mapped[bool] = mapped_column(Boolean, default=True)


class CropPlantingCycle(Base):
    __tablename__ = "crop_planting_cycles"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    farm_plot_id: Mapped[str] = mapped_column(String(64), ForeignKey("farm_plots.id"), index=True)
    farmer_id: Mapped[str] = mapped_column(String(64), ForeignKey("farmers.id"), index=True)
    crop_id: Mapped[str] = mapped_column(String(64), ForeignKey("crop_definitions.id"), index=True)
    crop_name: Mapped[str] = mapped_column(String(80))
    season_name: Mapped[str] = mapped_column(String(64), index=True)
    variety: Mapped[str] = mapped_column(String(80), default="Standard Certified")
    planted_area_ha: Mapped[float] = mapped_column(Float)
    planting_date: Mapped[str] = mapped_column(String(20))
    expected_harvest_date: Mapped[str | None] = mapped_column(String(20), nullable=True)
    actual_harvest_date: Mapped[str | None] = mapped_column(String(20), nullable=True)
    expected_yield_kg: Mapped[float] = mapped_column(Float, default=0.0)
    harvested_yield_kg: Mapped[float] = mapped_column(Float, default=0.0)
    status: Mapped[str] = mapped_column(String(32), default="Vegetative", index=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )
