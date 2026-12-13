from datetime import datetime, timezone
from sqlalchemy import DateTime, ForeignKey, Integer, JSON, String
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base


class AgroHub(Base):
    __tablename__ = "agro_hubs"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    hub_code: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120))
    state: Mapped[str] = mapped_column(String(80))
    managed_lgas: Mapped[list[str]] = mapped_column(JSON, default=list)
    manager_name: Mapped[str] = mapped_column(String(100))
    manager_phone: Mapped[str] = mapped_column(String(24))
    version: Mapped[int] = mapped_column(Integer, default=1)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )


class FarmerGroup(Base):
    __tablename__ = "farmer_groups"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    group_code: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120))
    lga: Mapped[str] = mapped_column(String(80), index=True)
    hub_id: Mapped[str] = mapped_column(String(64), ForeignKey("agro_hubs.id"), index=True)
    group_head_farmer_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    group_head_name: Mapped[str] = mapped_column(String(100))
    group_head_phone: Mapped[str] = mapped_column(String(24))
    cooperative: Mapped[str | None] = mapped_column(String(120), nullable=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )
