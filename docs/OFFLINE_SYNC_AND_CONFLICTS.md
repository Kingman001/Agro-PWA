# Offline-First Sync & Supervisor Conflict Resolution Policy

## 1. Mobile Offline Storage (`apps/mobile`)
- Uses `expo-sqlite` in WAL mode with local relational tables (`agro_hubs`, `farmer_groups`, `farmers`, `farm_plots`, `monitoring_logs`), an ordered mutation queue (`sync_outbox`), and a media queue (`media_upload_queue`).
- Every offline mutation uses a client-generated UUID (`entity_id`) and unique `mutation_id` so network retries are 100% idempotent.
- Photos are resized/compressed via `expo-image-manipulator` and uploaded directly to Cloudflare R2 / Amazon S3 using presigned PUT URLs (`POST /api/v1/media/presign` -> `PUT` -> `POST /api/v1/media/{id}/confirm`).

## 2. Conflict Resolution: Server-Wins + Supervisor Conflict Queue
When a mobile device pushes an `UPDATE` mutation for a `Farmer` or `FarmPlot` via `POST /api/v1/sync/push`:
1. The API checks `item.base_version == server_record.version`.
2. If versions match, the update is applied atomically and `server_record.version` increments.
3. If `item.base_version < server_record.version`, **Server-Wins** retains the authoritative database record and creates a `SyncConflict` entry (`status = PENDING_SUPERVISOR_REVIEW`) capturing:
   - `server_snapshot` (current DB state)
   - `client_snapshot` (incoming offline mobile state)
   - `conflicting_fields` (list of differing fields)
4. **Field Supervisors** or **Administrators** review queued conflicts side-by-side in:
   - Web Admin: `/conflicts` (`apps/web/src/app/conflicts/page.tsx`)
   - Mobile App: `/conflicts` (`apps/mobile/app/conflicts/index.tsx`)
5. Supervisors resolve via `POST /api/v1/sync/conflicts/{id}/resolve` with one of:
   - `KEEP_SERVER`
   - `ACCEPT_CLIENT`
   - `MERGE` (selecting individual fields from Server or Mobile)
   Every resolution updates `version += 1` and writes an immutable entry to `audit_logs`.
