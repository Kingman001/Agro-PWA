import * as SQLite from 'expo-sqlite';

export interface LocalFarmerRow {
  id: string;
  registration_number: string;
  full_name: string;
  phone: string;
  community: string;
  lga: string;
  hub_id: string;
  farmer_group_id: string;
  crops_json: string;
  primary_crop: string;
  farm_size_estimate_ha: number;
  status: string;
  version: number;
  sync_status: 'synced' | 'pending_sync' | 'conflict';
  updated_at: string;
}

export interface OutboxMutationRow {
  mutation_id: string;
  entity_type: 'farmer' | 'farm_plot' | 'monitoring_log';
  operation: 'CREATE' | 'UPDATE';
  entity_id: string;
  base_version: number;
  payload_json: string;
  retry_count: number;
  last_error: string | null;
  status: 'queued' | 'syncing' | 'conflict' | 'failed';
  created_at: string;
}

export interface MediaQueueRow {
  id: string;
  entity_type: 'farmer_photo' | 'farmer_id' | 'monitoring_photo';
  entity_id: string;
  local_uri: string;
  content_type: string;
  status: 'pending' | 'uploaded' | 'failed';
  remote_media_id: string | null;
  created_at: string;
}

let dbInstance: SQLite.SQLiteDatabase | null = null;

export async function getMobileDb(): Promise<SQLite.SQLiteDatabase> {
  if (dbInstance) return dbInstance;
  dbInstance = await SQLite.openDatabaseAsync('glean_agro_mobile.db');
  await dbInstance.execAsync(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS agro_hubs (
      id TEXT PRIMARY KEY NOT NULL,
      hub_code TEXT NOT NULL,
      name TEXT NOT NULL,
      state TEXT NOT NULL,
      managed_lgas_json TEXT NOT NULL,
      manager_name TEXT NOT NULL,
      manager_phone TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS farmer_groups (
      id TEXT PRIMARY KEY NOT NULL,
      group_code TEXT NOT NULL,
      name TEXT NOT NULL,
      lga TEXT NOT NULL,
      hub_id TEXT NOT NULL,
      group_head_name TEXT NOT NULL,
      group_head_phone TEXT NOT NULL,
      cooperative TEXT
    );

    CREATE TABLE IF NOT EXISTS farmers (
      id TEXT PRIMARY KEY NOT NULL,
      registration_number TEXT NOT NULL,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      community TEXT NOT NULL,
      lga TEXT NOT NULL,
      hub_id TEXT NOT NULL,
      farmer_group_id TEXT NOT NULL,
      crops_json TEXT NOT NULL,
      primary_crop TEXT NOT NULL,
      farm_size_estimate_ha REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      sync_status TEXT NOT NULL DEFAULT 'synced',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS farm_plots (
      id TEXT PRIMARY KEY NOT NULL,
      plot_code TEXT NOT NULL,
      farmer_id TEXT NOT NULL,
      location_name TEXT NOT NULL,
      lga TEXT NOT NULL,
      hub_id TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      area_hectares REAL NOT NULL,
      perimeter_meters INTEGER NOT NULL DEFAULT 0,
      crop_types_json TEXT NOT NULL,
      boundary_polygon_json TEXT NOT NULL,
      status TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      sync_status TEXT NOT NULL DEFAULT 'synced',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS monitoring_logs (
      id TEXT PRIMARY KEY NOT NULL,
      log_number TEXT NOT NULL,
      farm_plot_id TEXT NOT NULL,
      farmer_id TEXT NOT NULL,
      visit_date TEXT NOT NULL,
      crop_stage TEXT NOT NULL,
      pest_severity TEXT NOT NULL,
      weed_pressure TEXT NOT NULL,
      soil_moisture TEXT NOT NULL,
      estimated_yield_bags INTEGER NOT NULL DEFAULT 0,
      issues_detected TEXT NOT NULL DEFAULT '',
      recommendations TEXT NOT NULL DEFAULT '',
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      photo_local_uri TEXT,
      status TEXT NOT NULL DEFAULT 'Submitted',
      sync_status TEXT NOT NULL DEFAULT 'pending_sync'
    );

    CREATE TABLE IF NOT EXISTS sync_outbox (
      mutation_id TEXT PRIMARY KEY NOT NULL,
      entity_type TEXT NOT NULL,
      operation TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      base_version INTEGER NOT NULL DEFAULT 0,
      payload_json TEXT NOT NULL,
      retry_count INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      status TEXT NOT NULL DEFAULT 'queued',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS media_upload_queue (
      id TEXT PRIMARY KEY NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      local_uri TEXT NOT NULL,
      content_type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      remote_media_id TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sync_metadata (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
  `);
  return dbInstance;
}

export async function enqueueOfflineMutation(
  mutation: Omit<OutboxMutationRow, 'retry_count' | 'last_error' | 'status' | 'created_at'>
): Promise<void> {
  const db = await getMobileDb();
  await db.runAsync(
    `INSERT OR REPLACE INTO sync_outbox
     (mutation_id, entity_type, operation, entity_id, base_version, payload_json, retry_count, last_error, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, NULL, 'queued', ?)`,
    mutation.mutation_id,
    mutation.entity_type,
    mutation.operation,
    mutation.entity_id,
    mutation.base_version,
    mutation.payload_json,
    new Date().toISOString()
  );
}

export async function listPendingOutbox(): Promise<OutboxMutationRow[]> {
  const db = await getMobileDb();
  return db.getAllAsync<OutboxMutationRow>(
    `SELECT * FROM sync_outbox WHERE status IN ('queued', 'failed') ORDER BY created_at ASC`
  );
}

export async function enqueueMediaUpload(
  entry: Omit<MediaQueueRow, 'status' | 'remote_media_id' | 'created_at'>
): Promise<void> {
  const db = await getMobileDb();
  await db.runAsync(
    `INSERT OR REPLACE INTO media_upload_queue
     (id, entity_type, entity_id, local_uri, content_type, status, remote_media_id, created_at)
     VALUES (?, ?, ?, ?, ?, 'pending', NULL, ?)`,
    entry.id,
    entry.entity_type,
    entry.entity_id,
    entry.local_uri,
    entry.content_type,
    new Date().toISOString()
  );
}
