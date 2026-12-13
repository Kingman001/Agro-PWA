# Database Schema, Alembic Migrations & Firestore ETL

## 1. Running Alembic Migrations (PostgreSQL + PostGIS)

```bash
cd services/api
cp .env.example .env
# Set DATABASE_URL to your PostgreSQL + PostGIS instance (or run docker compose up -d postgres)
alembic upgrade head
```

### Spatial & Integrity Features in `0001_initial_postgis_schema.py`
- Enables `CREATE EXTENSION IF NOT EXISTS postgis;`
- Adds generated PostGIS column `farm_plots.geom geometry(Polygon, 4326)` with spatial `GIST` index (`idx_farm_plots_geom`).
- Enforces `CHECK (quantity > 0)` (`ck_warehouse_tx_quantity_positive`) on `warehouse_transactions`, normalizing adjustments via explicit `adjustment_direction` (`INCREASE` | `DECREASE`).

## 2. Migrating Legacy Firestore Data

Export your Firestore collections (`users`, `agroHubs`, `farmerGroups`, `farmers`, `farmPlots`, `fieldMonitoring`, `warehouseItems`, `warehouseTransactions`, `auditLogs`) to a JSON bundle, then preview and execute the idempotent ETL script:

```bash
# Dry-run validation (rolls back automatically)
python3 infra/migrations/firestore_to_pg.py --export-json ./firestore_export.json --dry-run

# Commit migration preserving legacy IDs and timestamps
python3 infra/migrations/firestore_to_pg.py --export-json ./firestore_export.json
```

### Normalization Rules Handled Automatically
- Harmonizes legacy `AuditLog.details` and `AuditLog.description` into `audit_logs.description`.
- Converts legacy negative `ADJUSTMENT` transactions (`tx-011` with `quantity: -2`) to strictly positive `quantity: 2` + `adjustment_direction: 'DECREASE'`.
- Parses both stringified GeoJSON and object array `boundaryPolygon` formats into WKT `POLYGON((...))` and geodesic metrics.
