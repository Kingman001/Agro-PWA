export const API_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

export async function apiFetch<T>(
  path: string,
  token: string | null,
  init?: RequestInit
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init?.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers,
  });
  if (!res.ok) {
    let detail = `API Error (${res.status})`;
    try {
      const body = await res.json();
      detail = body.detail || detail;
    } catch {
      // ignore json parse failure
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export interface ApiFarmer {
  id: string;
  registration_number: string;
  full_name: string;
  national_id: string;
  phone: string;
  community: string;
  lga: string;
  hub_id: string;
  farmer_group_id: string;
  cooperative: string;
  crops: string[];
  primary_crop: string;
  farm_size_estimate_ha: number;
  status: string;
  version: number;
}

export interface ApiFarmPlot {
  id: string;
  plot_code: string;
  farmer_id: string;
  location_name: string;
  lga: string;
  hub_id: string;
  latitude: number;
  longitude: number;
  area_hectares: number;
  perimeter_meters: number;
  crop_types: string[];
  status: string;
  boundary_polygon: Array<{ lat: number; lng: number }>;
  version: number;
}

export interface ApiSyncConflict {
  id: string;
  entity_type: 'farmer' | 'farm_plot';
  entity_id: string;
  entity_label: string;
  hub_id: string;
  lga: string;
  submitted_by_user_id: string;
  submitted_by_name: string;
  submitted_at: string;
  server_version: number;
  client_base_version: number;
  server_snapshot: Record<string, unknown>;
  client_snapshot: Record<string, unknown>;
  conflicting_fields: string[];
  status: string;
  resolution_notes: string | null;
  resolved_by_name: string | null;
  resolved_at: string | null;
}
