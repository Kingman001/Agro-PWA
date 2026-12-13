import type { AgroHub, LatLng, UserRole } from './schemas';

const EARTH_RADIUS_METERS = 6378137;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function calculatePolygonAreaHectares(coords: LatLng[]): number {
  if (!coords || coords.length < 3) return 0;
  let areaSqMeters = 0;
  const len = coords.length;
  for (let i = 0; i < len; i++) {
    const p1 = coords[i];
    const p2 = coords[(i + 1) % len];
    const lat1 = toRadians(p1.lat);
    const lng1 = toRadians(p1.lng);
    const lat2 = toRadians(p2.lat);
    const lng2 = toRadians(p2.lng);
    areaSqMeters += (lng2 - lng1) * (2 + Math.sin(lat1) + Math.sin(lat2));
  }
  areaSqMeters = Math.abs((areaSqMeters * EARTH_RADIUS_METERS * EARTH_RADIUS_METERS) / 2);
  return Number((areaSqMeters / 10000).toFixed(2));
}

export function calculatePolygonPerimeterMeters(coords: LatLng[]): number {
  if (!coords || coords.length < 2) return 0;
  let totalMeters = 0;
  const len = coords.length;
  for (let i = 0; i < len; i++) {
    const p1 = coords[i];
    const p2 = coords[(i + 1) % len];
    const dLat = toRadians(p2.lat - p1.lat);
    const dLng = toRadians(p2.lng - p1.lng);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRadians(p1.lat)) *
        Math.cos(toRadians(p2.lat)) *
        Math.sin(dLng / 2) *
        Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    totalMeters += EARTH_RADIUS_METERS * c;
  }
  return Math.round(totalMeters);
}

export function calculatePolygonCentroid(coords: LatLng[]): LatLng {
  if (!coords || coords.length === 0) {
    return { lat: 7.3775, lng: 3.947 };
  }
  const sum = coords.reduce(
    (acc, p) => ({ lat: acc.lat + p.lat, lng: acc.lng + p.lng }),
    { lat: 0, lng: 0 }
  );
  return {
    lat: Number((sum.lat / coords.length).toFixed(6)),
    lng: Number((sum.lng / coords.length).toFixed(6)),
  };
}

export function getHubForLga(lga: string, hubs: AgroHub[]): AgroHub | undefined {
  return hubs.find((hub) =>
    hub.managedLgas.some((managed) => managed.toLowerCase() === lga.toLowerCase())
  );
}

export const PERMISSIONS_MATRIX: Record<UserRole, string[]> = {
  Administrator: ['*'],
  'Field Supervisor': [
    'farmers:read',
    'farmers:update',
    'farmers:verify',
    'farms:read',
    'farms:create',
    'farms:update',
    'crops:read',
    'crops:write',
    'monitoring:read',
    'monitoring:review',
    'warehouse:read',
    'programmes:read',
    'programmes:write',
    'conflicts:review',
    'conflicts:resolve',
    'reports:read',
    'audit:read',
  ],
  'Field Officer': [
    'farmers:read',
    'farmers:create',
    'farmers:update_basic',
    'farms:read',
    'farms:create',
    'farms:update',
    'crops:read',
    'crops:write',
    'monitoring:read',
    'monitoring:create',
    'programmes:read',
    'reports:read',
    'calls:initiate',
  ],
  'Registration Officer': [
    'farmers:read',
    'farmers:create',
    'farmers:update_kyc',
    'groups:create',
    'farms:read',
    'programmes:read',
    'calls:initiate',
  ],
  'Warehouse Officer': [
    'warehouse:read',
    'warehouse:transact',
    'warehouse:items',
    'reports:read',
  ],
  'Management Viewer': [
    'farmers:read',
    'farms:read',
    'crops:read',
    'monitoring:read',
    'warehouse:read',
    'programmes:read',
    'reports:read',
    'audit:read',
  ],
};

export function hasPermission(role: UserRole, permission: string): boolean {
  const perms = PERMISSIONS_MATRIX[role] || [];
  return perms.includes('*') || perms.includes(permission);
}
