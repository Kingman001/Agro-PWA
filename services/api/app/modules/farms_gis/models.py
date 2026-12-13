from datetime import datetime, timezone
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, JSON, String
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base


class FarmPlot(Base):
    __tablename__ = "farm_plots"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    plot_code: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    # Invariant: strictly 1 owner farmer per farm plot
    farmer_id: Mapped[str] = mapped_column(String(64), ForeignKey("farmers.id"), index=True)
    location_name: Mapped[str] = mapped_column(String(120))
    lga: Mapped[str] = mapped_column(String(80), index=True)
    hub_id: Mapped[str] = mapped_column(String(64), ForeignKey("agro_hubs.id"), index=True)
    latitude: Mapped[float] = mapped_column(Float)
    longitude: Mapped[float] = mapped_column(Float)
    area_hectares: Mapped[float] = mapped_column(Float)
    perimeter_meters: Mapped[int] = mapped_column(Integer, default=0)
    gps_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    crop_types: Mapped[list[str]] = mapped_column(JSON, default=list)
    soil_type: Mapped[str] = mapped_column(String(80), default="Loam")
    irrigation_type: Mapped[str] = mapped_column(String(80), default="Rain-fed")
    status: Mapped[str] = mapped_column(String(32), default="Active", index=True)
    boundary_polygon: Mapped[list[dict[str, float]]] = mapped_column(JSON, default=list)
    boundary_wkt: Mapped[str] = mapped_column(String(4000), default="")
    health_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    mapped_by: Mapped[str] = mapped_column(String(64))
    mapped_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )
    version: Mapped[int] = mapped_column(Integer, default=1)
