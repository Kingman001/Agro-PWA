# Glean Agro Operations API Reference (`/api/v1`)

All endpoints (except `GET /health`) require an authenticated Clerk Bearer JWT (`Authorization: Bearer <token>`), verified via RS256 JWKS and mapped to a server-side `UserAccount` role.

## Endpoints by Module

- **Health**: `GET /health`
- **Auth & RBAC (`/users`)**: `GET /users/me`, `GET /users`, `POST /users`, `PATCH /users/{user_id}`
- **Agro Hubs & Farmer Groups (`/orgs`)**: `GET /orgs/hubs`, `POST /orgs/hubs`, `GET /orgs/groups`, `POST /orgs/groups`
- **Farmers (`/farmers`)**: `GET /farmers?q=...&status=ACTIVE|INACTIVE|ALL`, `GET /farmers/{id}`, `POST /farmers`, `PATCH /farmers/{id}`
- **Farm Plots & GIS (`/farms`)**: `GET /farms`, `POST /farms`, `PATCH /farms/{id}`
- **Crop Management (`/crops`)**: `GET /crops/catalog`, `POST /crops/catalog`, `GET /crops/cycles`, `POST /crops/cycles`
- **Field Monitoring & Calls (`/monitoring`)**: `GET /monitoring`, `POST /monitoring`, `PATCH /monitoring/{id}/review`, `POST /monitoring/calls`
- **Warehouse & Inventory Ledger (`/inventory`)**: `GET /inventory/warehouses`, `GET /inventory/items`, `GET /inventory/balances`, `GET /inventory/transactions`, `POST /inventory/transactions`
- **Agricultural Programmes (`/programmes`)**: `GET /programmes`, `POST /programmes`, `GET /programmes/{id}/enrollments`, `POST /programmes/{id}/enrollments`
- **Media Storage (`/media`)**: `POST /media/presign`, `POST /media/{id}/confirm`, `GET /media/{id}/url`
- **Reports & Audit (`/reports`)**: `GET /reports/audit-logs`, `GET /reports/hub-summary`
- **Offline Sync & Supervisor Conflicts (`/sync`)**: `POST /sync/push`, `GET /sync/pull`, `GET /sync/conflicts`, `POST /sync/conflicts/{id}/resolve`
