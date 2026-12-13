from datetime import datetime, timezone
from sqlalchemy import DateTime, Float, ForeignKey, Integer, JSON, String
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base


class Farmer(Base):
    __tablename__ = "farmers"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    registration_number: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(120), index=True)
    national_id: Mapped[str] = mapped_column(String(32), default="", index=True)
    phone: Mapped[str] = mapped_column(String(24), index=True)
    gender: Mapped[str] = mapped_column(String(16))
    date_of_birth: Mapped[str] = mapped_column(String(20))
    community: Mapped[str] = mapped_column(String(80), index=True)
    lga: Mapped[str] = mapped_column(String(80), index=True)
    hub_id: Mapped[str] = mapped_column(String(64), ForeignKey("agro_hubs.id"), index=True)
    farmer_group_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("farmer_groups.id"), index=True
    )
    cooperative: Mapped[str] = mapped_column(String(120), default="")
    crops: Mapped[list[str]] = mapped_column(JSON, default=list)
    primary_crop: Mapped[str] = mapped_column(String(60))
    farm_size_estimate_ha: Mapped[float] = mapped_column(Float, default=0.0)
    status: Mapped[str] = mapped_column(String(32), default="Pending Verification", index=True)
    photo_media_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    national_id_photo_media_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    gps_latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    gps_longitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    gps_accuracy_meters: Mapped[float | None] = mapped_column(Float, nullable=True)
    registered_by: Mapped[str] = mapped_column(String(64))
    registered_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )
    version: Mapped[int] = mapped_column(Integer, default=1)
