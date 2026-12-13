import math
from typing import Iterable


EARTH_RADIUS_METERS = 6378137.0


def calculate_polygon_area_hectares(coords: Iterable[dict[str, float]]) -> float:
    pts = list(coords)
    if len(pts) < 3:
        return 0.0
    area_sq_m = 0.0
    n = len(pts)
    for i in range(n):
        p1 = pts[i]
        p2 = pts[(i + 1) % n]
        lat1 = math.radians(p1["lat"])
        lng1 = math.radians(p1["lng"])
        lat2 = math.radians(p2["lat"])
        lng2 = math.radians(p2["lng"])
        area_sq_m += (lng2 - lng1) * (2.0 + math.sin(lat1) + math.sin(lat2))
    area_sq_m = abs((area_sq_m * EARTH_RADIUS_METERS * EARTH_RADIUS_METERS) / 2.0)
    return round(area_sq_m / 10000.0, 2)


def calculate_polygon_perimeter_meters(coords: Iterable[dict[str, float]]) -> int:
    pts = list(coords)
    if len(pts) < 2:
        return 0
    total = 0.0
    n = len(pts)
    for i in range(n):
        p1 = pts[i]
        p2 = pts[(i + 1) % n]
        d_lat = math.radians(p2["lat"] - p1["lat"])
        d_lng = math.radians(p2["lng"] - p1["lng"])
        a = (
            math.sin(d_lat / 2) ** 2
            + math.cos(math.radians(p1["lat"]))
            * math.cos(math.radians(p2["lat"]))
            * math.sin(d_lng / 2) ** 2
        )
        c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
        total += EARTH_RADIUS_METERS * c
    return round(total)


def calculate_centroid(coords: Iterable[dict[str, float]]) -> tuple[float, float]:
    pts = list(coords)
    if not pts:
        return (7.3775, 3.9470)
    avg_lat = sum(p["lat"] for p in pts) / len(pts)
    avg_lng = sum(p["lng"] for p in pts) / len(pts)
    return (round(avg_lat, 6), round(avg_lng, 6))


def to_wkt_polygon(coords: Iterable[dict[str, float]]) -> str:
    pts = list(coords)
    if len(pts) < 3:
        raise ValueError("At least 3 coordinates are required to construct a polygon.")
    ring = list(pts)
    if ring[0]["lat"] != ring[-1]["lat"] or ring[0]["lng"] != ring[-1]["lng"]:
        ring.append(ring[0])
    coord_str = ", ".join(f"{p['lng']} {p['lat']}" for p in ring)
    return f"POLYGON(({coord_str}))"


def to_wkt_point(lat: float, lng: float) -> str:
    return f"POINT({lng} {lat})"
