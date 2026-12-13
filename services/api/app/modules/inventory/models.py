from datetime import datetime, timezone
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base


class Warehouse(Base):
    __tablename__ = "warehouses"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    warehouse_code: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120))
    hub_id: Mapped[str] = mapped_column(String(64), ForeignKey("agro_hubs.id"), index=True)
    lga: Mapped[str] = mapped_column(String(80))
    active: Mapped[bool] = mapped_column(Boolean, default=True)


class WarehouseItem(Base):
    __tablename__ = "warehouse_items"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    item_code: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120))
    category: Mapped[str] = mapped_column(String(24), index=True)  # INPUT | PRODUCE
    sub_category: Mapped[str] = mapped_column(String(80))
    unit_of_measure: Mapped[str] = mapped_column(String(40))
    reorder_level: Mapped[float] = mapped_column(Float, default=0.0)
    standard_cost_per_unit: Mapped[float] = mapped_column(Float, default=0.0)
    active: Mapped[bool] = mapped_column(Boolean, default=True)


class WarehouseTransaction(Base):
    __tablename__ = "warehouse_transactions"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    idempotency_key: Mapped[str] = mapped_column(String(128), unique=True, index=True)
    transaction_number: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    warehouse_id: Mapped[str] = mapped_column(String(64), ForeignKey("warehouses.id"), index=True)
    destination_warehouse_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    item_id: Mapped[str] = mapped_column(String(64), ForeignKey("warehouse_items.id"), index=True)
    transaction_type: Mapped[str] = mapped_column(String(24), index=True)
    adjustment_direction: Mapped[str | None] = mapped_column(String(16), nullable=True)
    quantity: Mapped[float] = mapped_column(Float)  # Always strictly positive
    unit_of_measure: Mapped[str] = mapped_column(String(40))
    batch_number: Mapped[str | None] = mapped_column(String(64), nullable=True)
    reference_doc: Mapped[str] = mapped_column(String(120))
    source_destination: Mapped[str] = mapped_column(String(200))
    authorized_by: Mapped[str] = mapped_column(String(120))
    officer_id: Mapped[str] = mapped_column(String(64))
    officer_name: Mapped[str] = mapped_column(String(120))
    notes: Mapped[str | None] = mapped_column(String(500), nullable=True)
    running_balance_after: Mapped[float] = mapped_column(Float)
    timestamp: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), index=True
    )
