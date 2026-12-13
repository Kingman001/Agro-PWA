# Glean Agro Operations — Production Architecture

## Monorepo Layout

```
.
├── src/                      # Transitional Vite + React PWA (active live preview on port 3000)
├── packages/
│   └── shared/               # Strict TypeScript + Zod domain schemas, RBAC matrix, WGS84 geo utilities
├── services/
│   └── api/                  # Python FastAPI Modular Monolith (PostgreSQL + PostGIS, Clerk RBAC, S3/R2)
├── apps/
│   ├── mobile/               # React Native + Expo Router + NativeWind + Expo SQLite + MapLibre
│   └── web/                  # Next.js 15 App Router + Clerk + TanStack Query + MapLibre GL JS
├── infra/
│   ├── docker-compose.yml    # Local/staging stack (PostGIS 16, MinIO S3, Redis, FastAPI, Next.js)
│   └── migrations/           # Firestore export -> PostgreSQL/PostGIS idempotent ETL script
└── docs/                     # Architecture, database migrations, sync policy, and EAS deployment guides
```

## Core Domain Invariants (Enforced Server-Side)

1. **Farmer Group Membership**: Each farmer belongs to strictly **1** `FarmerGroup`, coordinated via its designated Group Head.
2. **LGA-Locked Agro Hubs**: Each `AgroHub` coordinates one or more Local Government Areas (`managed_lgas`). A farmer is strictly resolved to the Hub governing their LGA.
3. **Single-Owner Farm Plots**: A farmer may own multiple `FarmPlot` records across locations, while each `FarmPlot` belongs strictly to **1** owner `farmer_id`.
4. **Geospatial Boundaries**: Farm boundaries are stored as WGS84 polygons (`boundary_wkt` + PostGIS `geometry(Polygon, 4326)` with GIST index) and server-recalculated for geodesic area (Ha), perimeter (m), and centroid.
5. **Traceable Inventory Ledger**: Stock quantities are never directly edited; balances are deterministically derived from append-only `WarehouseTransaction` rows protected by `idempotency_key` and PostgreSQL `SELECT ... FOR UPDATE` locking.
6. **Security & RBAC**: Clerk JWT RS256 verification via JWKS and server-side `require_permission` / `require_roles` dependencies on every route.
