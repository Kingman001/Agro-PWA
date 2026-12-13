'use client';

import React, { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { ApiFarmPlot } from '@/lib/api';

export function MapLibrePlotsView({ plots }: { plots: ApiFarmPlot[] }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const styleUrl =
      process.env.NEXT_PUBLIC_MAPLIBRE_STYLE_URL ||
      'https://demotiles.maplibre.org/style.json';

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: styleUrl,
      center: [6.8, 8.2], // Nigeria centroid
      zoom: 5.5,
    });
    mapRef.current = map;

    map.on('load', () => {
      const features = plots
        .filter((p) => p.boundary_polygon && p.boundary_polygon.length >= 3)
        .map((p) => {
          const ring = [...p.boundary_polygon, p.boundary_polygon[0]].map((pt) => [
            pt.lng,
            pt.lat,
          ]);
          return {
            type: 'Feature' as const,
            geometry: {
              type: 'Polygon' as const,
              coordinates: [ring],
            },
            properties: {
              plot_code: p.plot_code,
              area_hectares: p.area_hectares,
              lga: p.lga,
              status: p.status,
            },
          };
        });

      map.addSource('farm-plots', {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features,
        },
      });

      map.addLayer({
        id: 'farm-plots-fill',
        type: 'fill',
        source: 'farm-plots',
        paint: {
          'fill-color': '#047857',
          'fill-opacity': 0.35,
        },
      });

      map.addLayer({
        id: 'farm-plots-outline',
        type: 'line',
        source: 'farm-plots',
        paint: {
          'line-color': '#1b4332',
          'line-width': 2,
        },
      });
    });

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [plots]);

  return (
    <div
      ref={containerRef}
      className="w-full h-[480px] rounded-xl border border-stone-200 overflow-hidden bg-stone-100"
    />
  );
}
