import { getMobileDb, listPendingOutbox, MediaQueueRow } from '../db/sqlite';

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

export interface SyncRunSummary {
  pushed: number;
  applied: number;
  conflicts: number;
  mediaUploaded: number;
  pulledFarmers: number;
  pulledPlots: number;
}

async function uploadQueuedMedia(token: string): Promise<number> {
  const db = await getMobileDb();
  const pending = await db.getAllAsync<MediaQueueRow>(
    `SELECT * FROM media_upload_queue WHERE status = 'pending'`
  );
  let uploadedCount = 0;

  for (const item of pending) {
    try {
      const presignRes = await fetch(`${API_BASE}/media/presign`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          entity_type: item.entity_type,
          entity_id: item.entity_id,
          filename: `${item.id}.jpg`,
          content_type: item.content_type,
        }),
      });
      if (!presignRes.ok) continue;
      const presign = await presignRes.json();

      // Upload binary file directly to S3/R2 when presigned mode is active
      if (presign.mode === 's3_presigned') {
        const localResp = await fetch(item.local_uri);
        const blob = await localResp.blob();
        const putRes = await fetch(presign.upload_url, {
          method: 'PUT',
          headers: { 'Content-Type': item.content_type },
          body: blob,
        });
        if (!putRes.ok) continue;
      }

      await fetch(`${API_BASE}/media/${presign.media_id}/confirm`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });

      await db.runAsync(
        `UPDATE media_upload_queue SET status = 'uploaded', remote_media_id = ? WHERE id = ?`,
        presign.media_id,
        item.id
      );
      uploadedCount += 1;
    } catch {
      await db.runAsync(
        `UPDATE media_upload_queue SET status = 'failed' WHERE id = ?`,
        item.id
      );
    }
  }
  return uploadedCount;
}

export async function runBidirectionalSync(
  token: string,
  deviceId: string
): Promise<SyncRunSummary> {
  const db = await getMobileDb();
  const mediaUploaded = await uploadQueuedMedia(token);
  const outbox = await listPendingOutbox();

  let applied = 0;
  let conflicts = 0;

  if (outbox.length > 0) {
    const pushRes = await fetch(`${API_BASE}/sync/push`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        device_id: deviceId,
        mutations: outbox.map((m) => ({
          mutation_id: m.mutation_id,
          entity_type: m.entity_type,
          operation: m.operation,
          entity_id: m.entity_id,
          base_version: m.base_version,
          payload: JSON.parse(m.payload_json),
        })),
      }),
    });

    if (!pushRes.ok) {
      throw new Error(`Sync push failed (${pushRes.status})`);
    }

    const pushData = await pushRes.json();
    for (const r of pushData.results as Array<{
      mutation_id: string;
      entity_type: string;
      entity_id: string;
      status: string;
      server_version?: number;
      message?: string;
    }>) {
      if (r.status === 'applied' || r.status === 'duplicate') {
        applied += 1;
        await db.runAsync(`DELETE FROM sync_outbox WHERE mutation_id = ?`, r.mutation_id);
        if (r.entity_type === 'farmer') {
          await db.runAsync(
            `UPDATE farmers SET sync_status = 'synced', version = COALESCE(?, version) WHERE id = ?`,
            r.server_version ?? null,
            r.entity_id
          );
        } else if (r.entity_type === 'farm_plot') {
          await db.runAsync(
            `UPDATE farm_plots SET sync_status = 'synced', version = COALESCE(?, version) WHERE id = ?`,
            r.server_version ?? null,
            r.entity_id
          );
        }
      } else if (r.status === 'conflict') {
        conflicts += 1;
        // Server-Wins + Supervisor Conflict Queue: flag locally so user sees supervisor review is pending
        await db.runAsync(
          `UPDATE sync_outbox SET status = 'conflict', last_error = ? WHERE mutation_id = ?`,
          r.message || 'Queued for supervisor review',
          r.mutation_id
        );
        if (r.entity_type === 'farmer') {
          await db.runAsync(
            `UPDATE farmers SET sync_status = 'conflict' WHERE id = ?`,
            r.entity_id
          );
        } else if (r.entity_type === 'farm_plot') {
          await db.runAsync(
            `UPDATE farm_plots SET sync_status = 'conflict' WHERE id = ?`,
            r.entity_id
          );
        }
      } else {
        await db.runAsync(
          `UPDATE sync_outbox SET status = 'failed', retry_count = retry_count + 1, last_error = ? WHERE mutation_id = ?`,
          r.message || 'Rejected by server validation',
          r.mutation_id
        );
      }
    }
  }

  // Incremental delta pull
  const lastRow = await db.getFirstAsync<{ value: string }>(
    `SELECT value FROM sync_metadata WHERE key = 'last_pulled_at'`
  );
  const pullUrl = lastRow?.value
    ? `${API_BASE}/sync/pull?since=${encodeURIComponent(lastRow.value)}`
    : `${API_BASE}/sync/pull`;

  const pullRes = await fetch(pullUrl, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!pullRes.ok) {
    throw new Error(`Sync pull failed (${pullRes.status})`);
  }
  const delta = await pullRes.json();

  for (const h of delta.hubs || []) {
    await db.runAsync(
      `INSERT OR REPLACE INTO agro_hubs (id, hub_code, name, state, managed_lgas_json, manager_name, manager_phone)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      h.id,
      h.hub_code,
      h.name,
      h.state,
      JSON.stringify(h.managed_lgas),
      h.manager_name,
      h.manager_phone
    );
  }

  for (const g of delta.groups || []) {
    await db.runAsync(
      `INSERT OR REPLACE INTO farmer_groups (id, group_code, name, lga, hub_id, group_head_name, group_head_phone, cooperative)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      g.id,
      g.group_code,
      g.name,
      g.lga,
      g.hub_id,
      g.group_head_name,
      g.group_head_phone,
      g.cooperative || null
    );
  }

  for (const f of delta.farmers || []) {
    await db.runAsync(
      `INSERT OR REPLACE INTO farmers
       (id, registration_number, full_name, phone, community, lga, hub_id, farmer_group_id, crops_json, primary_crop, farm_size_estimate_ha, status, version, sync_status, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced', ?)`,
      f.id,
      f.registration_number,
      f.full_name,
      f.phone,
      f.community,
      f.lga,
      f.hub_id,
      f.farmer_group_id,
      JSON.stringify(f.crops),
      f.primary_crop,
      f.farm_size_estimate_ha,
      f.status,
      f.version,
      delta.server_time
    );
  }

  for (const p of delta.farm_plots || []) {
    await db.runAsync(
      `INSERT OR REPLACE INTO farm_plots
       (id, plot_code, farmer_id, location_name, lga, hub_id, latitude, longitude, area_hectares, perimeter_meters, crop_types_json, boundary_polygon_json, status, version, sync_status, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced', ?)`,
      p.id,
      p.plot_code,
      p.farmer_id,
      p.location_name,
      p.lga,
      p.hub_id,
      p.latitude,
      p.longitude,
      p.area_hectares,
      p.perimeter_meters,
      JSON.stringify(p.crop_types),
      JSON.stringify(p.boundary_polygon),
      p.status,
      p.version,
      delta.server_time
    );
  }

  await db.runAsync(
    `INSERT OR REPLACE INTO sync_metadata (key, value) VALUES ('last_pulled_at', ?)`,
    delta.server_time
  );

  return {
    pushed: outbox.length,
    applied,
    conflicts,
    mediaUploaded,
    pulledFarmers: (delta.farmers || []).length,
    pulledPlots: (delta.farm_plots || []).length,
  };
}
