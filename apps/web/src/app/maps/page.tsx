'use client';

import React from 'react';
import { useAuth } from '@clerk/nextjs';
import { useQuery } from '@tanstack/react-query';
import { apiFetch, ApiFarmPlot } from '@/lib/api';
import { MapLibrePlotsView } from '@/components/MapLibrePlotsView';

export default function FarmMapsPage() {
  const { getToken } = useAuth();
  const { data: plots = [] } = useQuery({
    queryKey: ['farm-plots'],
    queryFn: async () => apiFetch<ApiFarmPlot[]>('/farms', await getToken()),
  });

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-stone-900">Farm Profiles & GIS Polygons</h1>
        <p className="text-xs text-stone-500">
          PostGIS WGS84 polygons • Strictly 1 single owner farmer per farm plot
        </p>
      </div>

      <MapLibrePlotsView plots={plots} />

      <div className="bg-white rounded-xl border border-stone-200 overflow-hidden">
        <table className="w-full text-xs text-left">
          <thead className="bg-stone-100 border-b border-stone-200 text-stone-600 uppercase">
            <tr>
              <th className="py-2.5 px-3">Plot Code</th>
              <th className="py-2.5 px-3">Location</th>
              <th className="py-2.5 px-3">LGA</th>
              <th className="py-2.5 px-3">Owner Farmer ID</th>
              <th className="py-2.5 px-3">Crops</th>
              <th className="py-2.5 px-3 text-right">Area (Ha)</th>
              <th className="py-2.5 px-3 text-right">Perimeter (m)</th>
              <th className="py-2.5 px-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-200">
            {plots.map((p) => (
              <tr key={p.id} className="hover:bg-stone-50">
                <td className="py-2.5 px-3 font-mono font-bold text-emerald-800">{p.plot_code}</td>
                <td className="py-2.5 px-3 font-medium">{p.location_name}</td>
                <td className="py-2.5 px-3">{p.lga}</td>
                <td className="py-2.5 px-3 font-mono">{p.farmer_id}</td>
                <td className="py-2.5 px-3">{p.crop_types.join(', ')}</td>
                <td className="py-2.5 px-3 text-right font-mono font-bold">
                  {p.area_hectares.toFixed(2)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono">{p.perimeter_meters}</td>
                <td className="py-2.5 px-3">{p.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
