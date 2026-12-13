export interface LatLng {
  lat: number;
  lng: number;
}

const EARTH_RADIUS_METERS = 6378137;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function calculatePolygonAreaHectares(coords: LatLng[]): number {
  if (!coords || coords.length < 3) return 0;
  let areaSqMeters = 0;
  for (let i = 0; i < coords.length; i++) {
    const p1 = coords[i];
    const p2 = coords[(i + 1) % coords.length];
    areaSqMeters +=
      (toRadians(p2.lng) - toRadians(p1.lng)) *
      (2 + Math.sin(toRadians(p1.lat)) + Math.sin(toRadians(p2.lat)));
  }
  areaSqMeters = Math.abs((areaSqMeters * EARTH_RADIUS_METERS * EARTH_RADIUS_METERS) / 2);
  return Number((areaSqMeters / 10000).toFixed(2));
}

export function calculatePolygonPerimeterMeters(coords: LatLng[]): number {
  if (!coords || coords.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < coords.length; i++) {
    const p1 = coords[i];
    const p2 = coords[(i + 1) % coords.length];
    const dLat = toRadians(p2.lat - p1.lat);
    const dLng = toRadians(p2.lng - p1.lng);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRadians(p1.lat)) * Math.cos(toRadians(p2.lat)) * Math.sin(dLng / 2) ** 2;
    total += EARTH_RADIUS_METERS * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }
  return Math.round(total);
}

export function calculateCentroid(coords: LatLng[]): LatLng {
  if (!coords.length) return { lat: 7.3775, lng: 3.947 };
  const sum = coords.reduce(
    (acc, pt) => ({ lat: acc.lat + pt.lat, lng: acc.lng + pt.lng }),
    { lat: 0, lng: 0 }
  );
  return {
    lat: Number((sum.lat / coords.length).toFixed(6)),
    lng: Number((sum.lng / coords.length).toFixed(6)),
  };
}
