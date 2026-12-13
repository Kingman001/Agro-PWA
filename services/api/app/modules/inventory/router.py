import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.audit import record_audit_event
from app.core.database import get_db
from app.core.security import AuthenticatedActor, require_permission
from app.modules.inventory.models import Warehouse, WarehouseItem, WarehouseTransaction

router = APIRouter(prefix="/inventory", tags=["Warehouse & Inventory Ledger"])


class WarehouseOut(BaseModel):
    id: str
    warehouse_code: str
    name: str
    hub_id: str
    lga: str
    active: bool

    model_config = {"from_attributes": True}


class WarehouseItemOut(BaseModel):
    id: str
    item_code: str
    name: str
    category: str
    sub_category: str
    unit_of_measure: str
    reorder_level: float
    standard_cost_per_unit: float
    active: bool

    model_config = {"from_attributes": True}


class WarehouseTxOut(BaseModel):
    id: str
    idempotency_key: str
    transaction_number: str
    warehouse_id: str
    destination_warehouse_id: str | None
    item_id: str
    transaction_type: str
    adjustment_direction: str | None
    quantity: float
    unit_of_measure: str
    batch_number: str | None
    reference_doc: str
    source_destination: str
    authorized_by: str
    officer_id: str
    officer_name: str
    notes: str | None
    running_balance_after: float
    timestamp: datetime

    model_config = {"from_attributes": True}


class WarehouseTxCreate(BaseModel):
    idempotency_key: str = Field(min_length=8, max_length=128)
    warehouse_id: str
    destination_warehouse_id: str | None = None
    item_id: str
    transaction_type: str = Field(pattern="^(RECEIPT|ISSUE|TRANSFER|DISPATCH|RETURN|ADJUSTMENT)$")
    adjustment_direction: str | None = Field(default=None, pattern="^(INCREASE|DECREASE)$")
    quantity: float = Field(gt=0)
    batch_number: str | None = None
    reference_doc: str = Field(min_length=2, max_length=120)
    source_destination: str = Field(min_length=2, max_length=200)
    authorized_by: str = Field(min_length=2, max_length=120)
    notes: str | None = None


class ComputedStockBalanceOut(BaseModel):
    warehouse_id: str | None
    item_id: str
    item_code: str
    item_name: str
    category: str
    unit_of_measure: str
    total_receipts: float
    total_issues: float
    total_dispatches: float
    total_returns: float
    total_adjustments: float
    current_stock: float
    reorder_level: float
    status: str


def compute_item_stock_delta(tx: WarehouseTransaction, warehouse_id: str | None = None) -> float:
    qty = float(tx.quantity)
    if tx.transaction_type in ("RECEIPT", "RETURN"):
        return qty
    if tx.transaction_type in ("ISSUE", "DISPATCH"):
        return -qty
    if tx.transaction_type == "ADJUSTMENT":
        return -qty if tx.adjustment_direction == "DECREASE" else qty
    if tx.transaction_type == "TRANSFER":
        if not warehouse_id:
            return 0.0
        if tx.warehouse_id == warehouse_id:
            return -qty
        if tx.destination_warehouse_id == warehouse_id:
            return qty
    return 0.0


def calculate_warehouse_item_balance(
    db: Session, item_id: str, warehouse_id: str | None = None
) -> float:
    q = db.query(WarehouseTransaction).filter(WarehouseTransaction.item_id == item_id)
    if warehouse_id:
        q = q.filter(
            (WarehouseTransaction.warehouse_id == warehouse_id)
            | (WarehouseTransaction.destination_warehouse_id == warehouse_id)
        )
    txs = q.order_by(WarehouseTransaction.timestamp.asc()).all()
    return round(sum(compute_item_stock_delta(tx, warehouse_id) for tx in txs), 4)


def post_inventory_transaction(
    db: Session,
    payload: WarehouseTxCreate,
    actor: AuthenticatedActor,
) -> WarehouseTransaction:
    # 1. Idempotency check prevents duplicate postings during mobile retries
    existing = (
        db.query(WarehouseTransaction)
        .filter(WarehouseTransaction.idempotency_key == payload.idempotency_key)
        .first()
    )
    if existing:
        return existing

    # 2. Row-level lock on WarehouseItem for serialized ledger check (PostgreSQL FOR UPDATE)
    item_query = db.query(WarehouseItem).filter(WarehouseItem.id == payload.item_id)
    if db.bind and db.bind.dialect.name == "postgresql":
        item_query = item_query.with_for_update()
    item = item_query.first()
    if not item or not item.active:
        raise HTTPException(status_code=422, detail="Active warehouse item not found.")

    warehouse = db.query(Warehouse).filter(Warehouse.id == payload.warehouse_id).first()
    if not warehouse:
        raise HTTPException(status_code=422, detail="Source warehouse not found.")

    if payload.transaction_type == "TRANSFER":
        if not payload.destination_warehouse_id or payload.destination_warehouse_id == payload.warehouse_id:
            raise HTTPException(status_code=422, detail="TRANSFER requires a distinct destination_warehouse_id.")
        dest = db.query(Warehouse).filter(Warehouse.id == payload.destination_warehouse_id).first()
        if not dest:
            raise HTTPException(status_code=422, detail="Destination warehouse not found.")

    if payload.transaction_type == "ADJUSTMENT" and not payload.adjustment_direction:
        raise HTTPException(
            status_code=422,
            detail="ADJUSTMENT transactions must explicitly specify adjustment_direction (INCREASE or DECREASE).",
        )

    current_balance = calculate_warehouse_item_balance(db, item.id, payload.warehouse_id)
    is_outbound = payload.transaction_type in ("ISSUE", "DISPATCH", "TRANSFER") or (
        payload.transaction_type == "ADJUSTMENT" and payload.adjustment_direction == "DECREASE"
    )
    if is_outbound and payload.quantity > current_balance:
        raise HTTPException(
            status_code=422,
            detail=f"Insufficient stock at '{warehouse.name}': requested {payload.quantity} {item.unit_of_measure}, available {current_balance}.",
        )

    projected = round(
        current_balance - payload.quantity if is_outbound else current_balance + payload.quantity,
        4,
    )
    tx_num = f"TX-{payload.transaction_type[:3]}-{datetime.now(timezone.utc).strftime('%Y%m%d')}-{str(uuid.uuid4())[:6].upper()}"

    tx = WarehouseTransaction(
        id=str(uuid.uuid4()),
        idempotency_key=payload.idempotency_key,
        transaction_number=tx_num,
        warehouse_id=payload.warehouse_id,
        destination_warehouse_id=payload.destination_warehouse_id,
        item_id=item.id,
        transaction_type=payload.transaction_type,
        adjustment_direction=payload.adjustment_direction,
        quantity=payload.quantity,
        unit_of_measure=item.unit_of_measure,
        batch_number=payload.batch_number,
        reference_doc=payload.reference_doc,
        source_destination=payload.source_destination,
        authorized_by=payload.authorized_by,
        officer_id=actor.user_id,
        officer_name=actor.display_name,
        notes=payload.notes,
        running_balance_after=projected,
    )
    db.add(tx)
    record_audit_event(
        db,
        actor_uid=actor.user_id,
        actor_name=actor.display_name,
        actor_role=actor.role,
        action="STOCK_LEDGER_TRANSACTION_RECORDED",
        target_entity="WarehouseTransaction",
        target_id=tx.id,
        description=f"{tx.transaction_type} {tx.quantity} {tx.unit_of_measure} of {item.name} ({tx.reference_doc})",
    )
    return tx


@router.get("/warehouses", response_model=list[WarehouseOut])
def list_warehouses(
    _actor: AuthenticatedActor = Depends(require_permission("warehouse:read")),
    db: Session = Depends(get_db),
):
    return db.query(Warehouse).filter(Warehouse.active.is_(True)).all()


@router.get("/items", response_model=list[WarehouseItemOut])
def list_items(
    _actor: AuthenticatedActor = Depends(require_permission("warehouse:read")),
    db: Session = Depends(get_db),
):
    return db.query(WarehouseItem).order_by(WarehouseItem.item_code.asc()).all()


@router.get("/balances", response_model=list[ComputedStockBalanceOut])
def get_computed_balances(
    warehouse_id: str | None = None,
    _actor: AuthenticatedActor = Depends(require_permission("warehouse:read")),
    db: Session = Depends(get_db),
):
    items = db.query(WarehouseItem).filter(WarehouseItem.active.is_(True)).all()
    tx_query = db.query(WarehouseTransaction)
    if warehouse_id:
        tx_query = tx_query.filter(
            (WarehouseTransaction.warehouse_id == warehouse_id)
            | (WarehouseTransaction.destination_warehouse_id == warehouse_id)
        )
    all_txs = tx_query.order_by(WarehouseTransaction.timestamp.asc()).all()

    results: list[ComputedStockBalanceOut] = []
    for item in items:
        item_txs = [t for t in all_txs if t.item_id == item.id]
        receipts = sum(t.quantity for t in item_txs if t.transaction_type == "RECEIPT")
        issues = sum(t.quantity for t in item_txs if t.transaction_type == "ISSUE")
        dispatches = sum(t.quantity for t in item_txs if t.transaction_type == "DISPATCH")
        returns = sum(t.quantity for t in item_txs if t.transaction_type == "RETURN")
        adjustments = sum(
            (-t.quantity if t.adjustment_direction == "DECREASE" else t.quantity)
            for t in item_txs
            if t.transaction_type == "ADJUSTMENT"
        )
        stock = round(sum(compute_item_stock_delta(t, warehouse_id) for t in item_txs), 4)
        status_str = "Critical" if stock <= 0 else ("Low Stock" if stock <= item.reorder_level else "In Stock")
        results.append(
            ComputedStockBalanceOut(
                warehouse_id=warehouse_id,
                item_id=item.id,
                item_code=item.item_code,
                item_name=item.name,
                category=item.category,
                unit_of_measure=item.unit_of_measure,
                total_receipts=receipts,
                total_issues=issues,
                total_dispatches=dispatches,
                total_returns=returns,
                total_adjustments=adjustments,
                current_stock=stock,
                reorder_level=item.reorder_level,
                status=status_str,
            )
        )
    return results


@router.get("/transactions", response_model=list[WarehouseTxOut])
def list_transactions(
    warehouse_id: str | None = None,
    item_id: str | None = None,
    _actor: AuthenticatedActor = Depends(require_permission("warehouse:read")),
    db: Session = Depends(get_db),
):
    q = db.query(WarehouseTransaction)
    if warehouse_id:
        q = q.filter(WarehouseTransaction.warehouse_id == warehouse_id)
    if item_id:
        q = q.filter(WarehouseTransaction.item_id == item_id)
    return q.order_by(WarehouseTransaction.timestamp.desc()).all()


@router.post("/transactions", response_model=WarehouseTxOut, status_code=201)
def record_transaction(
    payload: WarehouseTxCreate,
    actor: AuthenticatedActor = Depends(require_permission("warehouse:transact")),
    db: Session = Depends(get_db),
):
    tx = post_inventory_transaction(db, payload, actor)
    db.commit()
    db.refresh(tx)
    return tx
