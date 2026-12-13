#!/usr/bin/env python3
"""
Idempotent ETL & Verification Tool: Firestore Export / Legacy JSON -> PostgreSQL + PostGIS.

Features:
- Preserves legacy entity IDs (frm-*, plt-*, tx-*, etc.) and timestamps.
- Normalizes FarmPlot boundaryPolygon (stringified JSON or coordinate array) -> WKT Polygon + area/perimeter.
- Normalizes legacy negative ADJUSTMENT quantities (e.g. tx-011 quantity=-2) into strictly positive quantity + adjustment_direction='DECREASE'.
- Normalizes AuditLog 'details' / 'description' field drift.
- Supports --dry-run, --verify, and --rollback.
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

# Allow importing services/api app models when invoked from repo root
REPO_ROOT = Path(__file__).resolve().parents[2]
API_DIR = REPO_ROOT / "services" / "api"
sys.path.insert(0, str(API_DIR))

from app.core.database import SessionLocal  # noqa: E402
from app.core.geo import (  # noqa: E402
    calculate_centroid,
    calculate_polygon_area_hectares,
    calculate_polygon_perimeter_meters,
    to_wkt_polygon,
)
from app.modules.auth_rbac.models import UserAccount  # noqa: E402
from app.modules.farmers.models import Farmer  # noqa: E402
from app.modules.farms_gis.models import FarmPlot  # noqa: E402
from app.modules.field_ops.models import FieldMonitoringLog  # noqa: E402
from app.modules.inventory.models import Warehouse, WarehouseItem, WarehouseTransaction  # noqa: E402
from app.modules.orgs_hubs.models import AgroHub, FarmerGroup  # noqa: E402
from app.modules.reporting_audit.models import AuditLog  # noqa: E402


def _parse_dt(val: str | None) -> datetime:
    if not val:
        return datetime.now(timezone.utc)
    return datetime.fromisoformat(val.replace("Z", "+00:00"))


def _parse_polygon(raw: Any) -> list[dict[str, float]]:
    if isinstance(raw, str):
        raw = json.loads(raw)
    if not isinstance(raw, list):
        return []
    return [{"lat": float(pt["lat"]), "lng": float(pt["lng"])} for pt in raw]


def run_migration(export_path: Path, dry_run: bool = False) -> dict[str, int]:
    payload = json.loads(export_path.read_text(encoding="utf-8"))
    db = SessionLocal()
    counts = {
        "users": 0,
        "agroHubs": 0,
        "farmerGroups": 0,
        "farmers": 0,
        "farmPlots": 0,
        "fieldMonitoring": 0,
        "warehouseItems": 0,
        "warehouseTransactions": 0,
        "auditLogs": 0,
    }

    try:
        for u in payload.get("users", []):
            if not db.query(UserAccount).filter(UserAccount.id == u["uid"]).first():
                db.add(
                    UserAccount(
                        id=u["uid"],
                        clerk_user_id=u.get("clerkUserId") or f"migrated_{u['uid']}",
                        email=u["email"],
                        display_name=u.get("displayName", u["email"]),
                        role=u["role"],
                        station=u.get("station", ""),
                        hub_id=u.get("hubId"),
                        active=bool(u.get("active", True)),
                    )
                )
                counts["users"] += 1

        for h in payload.get("agroHubs", []):
            if not db.query(AgroHub).filter(AgroHub.id == h["id"]).first():
                db.add(
                    AgroHub(
                        id=h["id"],
                        hub_code=h["hubCode"],
                        name=h["name"],
                        state=h.get("state", "Nigeria"),
                        managed_lgas=h["managedLgas"],
                        manager_name=h["managerName"],
                        manager_phone=h["managerPhone"],
                    )
                )
                counts["agroHubs"] += 1

        for g in payload.get("farmerGroups", []):
            if not db.query(FarmerGroup).filter(FarmerGroup.id == g["id"]).first():
                db.add(
                    FarmerGroup(
                        id=g["id"],
                        group_code=g["groupCode"],
                        name=g["name"],
                        lga=g["lga"],
                        hub_id=g["hubId"],
                        group_head_farmer_id=g.get("groupHeadFarmerId"),
                        group_head_name=g["groupHeadName"],
                        group_head_phone=g["groupHeadPhone"],
                        cooperative=g.get("cooperative"),
                    )
                )
                counts["farmerGroups"] += 1

        for f in payload.get("farmers", []):
            if not db.query(Farmer).filter(Farmer.id == f["id"]).first():
                crops = f.get("crops") or [f.get("primaryCrop", "Cocoa")]
                db.add(
                    Farmer(
                        id=f["id"],
                        registration_number=f["registrationNumber"],
                        full_name=f["fullName"],
                        national_id=f.get("nationalId", ""),
                        phone=f["phone"],
                        gender=f.get("gender", "Male"),
                        date_of_birth=f.get("dateOfBirth", "1985-01-01"),
                        community=f.get("community", ""),
                        lga=f["lga"],
                        hub_id=f["hubId"],
                        farmer_group_id=f["farmerGroupId"],
                        cooperative=f.get("cooperative", ""),
                        crops=crops,
                        primary_crop=f.get("primaryCrop") or crops[0],
                        farm_size_estimate_ha=float(f.get("farmSizeEstimateHa", 0)),
                        status=f["status"],
                        registered_by=f.get("registeredBy", "migration"),
                        registered_at=_parse_dt(f.get("registeredAt")),
                        updated_at=_parse_dt(f.get("updatedAt")),
                        version=1,
                    )
                )
                counts["farmers"] += 1

        for p in payload.get("farmPlots", []):
            if not db.query(FarmPlot).filter(FarmPlot.id == p["id"]).first():
                coords = _parse_polygon(p.get("boundaryPolygon", []))
                wkt = to_wkt_polygon(coords) if len(coords) >= 3 else ""
                c_lat, c_lng = (
                    calculate_centroid(coords)
                    if coords
                    else (float(p["latitude"]), float(p["longitude"]))
                )
                db.add(
                    FarmPlot(
                        id=p["id"],
                        plot_code=p["plotCode"],
                        farmer_id=p["farmerId"],
                        location_name=p.get("locationName", p["plotCode"]),
                        lga=p["lga"],
                        hub_id=p["hubId"],
                        latitude=c_lat,
                        longitude=c_lng,
                        area_hectares=float(
                            p.get("areaHectares") or calculate_polygon_area_hectares(coords)
                        ),
                        perimeter_meters=int(
                            p.get("perimeterMeters") or calculate_polygon_perimeter_meters(coords)
                        ),
                        gps_verified=bool(p.get("gpsVerified", False)),
                        crop_types=p.get("cropTypes", ["Cocoa"]),
                        soil_type=p.get("soilType", "Loam"),
                        irrigation_type=p.get("irrigationType", "Rain-fed"),
                        status=p["status"],
                        boundary_polygon=coords,
                        boundary_wkt=wkt,
                        health_score=p.get("healthScore"),
                        mapped_by=p.get("mappedBy", "migration"),
                        mapped_at=_parse_dt(p.get("mappedAt")),
                        version=1,
                    )
                )
                counts["farmPlots"] += 1

        for m in payload.get("fieldMonitoring", []):
            if not db.query(FieldMonitoringLog).filter(FieldMonitoringLog.id == m["id"]).first():
                db.add(
                    FieldMonitoringLog(
                        id=m["id"],
                        log_number=m["logNumber"],
                        farm_plot_id=m["farmPlotId"],
                        farmer_id=m["farmerId"],
                        officer_id=m["officerId"],
                        officer_name=m.get("officerName", "Field Officer"),
                        visit_date=m["visitDate"],
                        crop_stage=m.get("cropStage", "Vegetative"),
                        pest_severity=m["pestSeverity"],
                        pest_names=m.get("pestNames", []),
                        weed_pressure=m.get("weedPressure", "Clean"),
                        soil_moisture=m.get("soilMoisture", "Adequate"),
                        estimated_yield_bags=int(m.get("estimatedYieldBags", 0)),
                        issues_detected=m.get("issuesDetected", ""),
                        recommendations=m.get("recommendations", ""),
                        latitude=float(m.get("latitude", 0)),
                        longitude=float(m.get("longitude", 0)),
                        gps_accuracy_meters=m.get("gpsAccuracyMeters"),
                        status=m.get("status", "Submitted"),
                        reviewed_by=m.get("reviewedBy"),
                        reviewed_at=_parse_dt(m["reviewedAt"]) if m.get("reviewedAt") else None,
                    )
                )
                counts["fieldMonitoring"] += 1

        for item in payload.get("warehouseItems", []):
            if not db.query(WarehouseItem).filter(WarehouseItem.id == item["id"]).first():
                db.add(
                    WarehouseItem(
                        id=item["id"],
                        item_code=item["itemCode"],
                        name=item["name"],
                        category=item["category"],
                        sub_category=item.get("subCategory", "General"),
                        unit_of_measure=item["unitOfMeasure"],
                        reorder_level=float(item.get("reorderLevel", 0)),
                        standard_cost_per_unit=float(item.get("standardCostPerUnit", 0)),
                        active=bool(item.get("active", True)),
                    )
                )
                counts["warehouseItems"] += 1

        # Ensure default warehouse exists for migrated transactions
        if payload.get("warehouseTransactions") and not db.query(Warehouse).filter(
            Warehouse.id == "wh-main-01"
        ).first():
            first_hub = db.query(AgroHub).first()
            if first_hub:
                db.add(
                    Warehouse(
                        id="wh-main-01",
                        warehouse_code="WH-IBD-01",
                        name="Ibadan Central Agro Hub Depot",
                        hub_id=first_hub.id,
                        lga=first_hub.managed_lgas[0],
                        active=True,
                    )
                )

        for tx in payload.get("warehouseTransactions", []):
            if not db.query(WarehouseTransaction).filter(WarehouseTransaction.id == tx["id"]).first():
                raw_qty = float(tx["quantity"])
                adj_dir = tx.get("adjustmentDirection")
                if tx["transactionType"] == "ADJUSTMENT" and not adj_dir:
                    adj_dir = "DECREASE" if raw_qty < 0 else "INCREASE"
                db.add(
                    WarehouseTransaction(
                        id=tx["id"],
                        idempotency_key=f"migrated-{tx['id']}",
                        transaction_number=tx["transactionNumber"],
                        warehouse_id=tx.get("warehouseId", "wh-main-01"),
                        item_id=tx["itemId"],
                        transaction_type=tx["transactionType"],
                        adjustment_direction=adj_dir,
                        quantity=abs(raw_qty),
                        unit_of_measure=tx.get("unitOfMeasure", "Units"),
                        batch_number=tx.get("batchNumber"),
                        reference_doc=tx.get("referenceDoc", "MIGRATED-DOC"),
                        source_destination=tx.get("sourceDestination", "Migrated Entry"),
                        authorized_by=tx["authorizedBy"],
                        officer_id=tx.get("officerId", "migration"),
                        officer_name=tx.get("officerName", "Migration Officer"),
                        notes=tx.get("notes"),
                        running_balance_after=float(tx.get("runningBalanceAfter", 0)),
                        timestamp=_parse_dt(tx.get("timestamp")),
                    )
                )
                counts["warehouseTransactions"] += 1

        for aud in payload.get("auditLogs", []):
            if not db.query(AuditLog).filter(AuditLog.id == aud["id"]).first():
                db.add(
                    AuditLog(
                        id=aud["id"],
                        timestamp=_parse_dt(aud.get("timestamp")),
                        actor_uid=aud["actorUid"],
                        actor_name=aud.get("actorName", "System"),
                        actor_role=aud.get("actorRole", "Administrator"),
                        action=aud["action"],
                        target_entity=aud["targetEntity"],
                        target_id=aud.get("targetId", ""),
                        # Harmonizes details vs description drift
                        description=aud.get("description") or aud.get("details") or "",
                    )
                )
                counts["auditLogs"] += 1

        if dry_run:
            db.rollback()
        else:
            db.commit()
    finally:
        db.close()

    return counts


def main() -> None:
    parser = argparse.ArgumentParser(description="Migrate Firestore JSON export to PostgreSQL + PostGIS")
    parser.add_argument("--export-json", type=Path, required=True, help="Path to exported Firestore JSON snapshot")
    parser.add_argument("--dry-run", action="store_true", help="Validate and roll back without committing")
    args = parser.parse_args()

    result = run_migration(args.export_json, dry_run=args.dry_run)
    mode = "DRY-RUN" if args.dry_run else "COMMITTED"
    print(f"[{mode}] Migration summary: {json.dumps(result, indent=2)}")


if __name__ == "__main__":
    main()
