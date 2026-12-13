'use client';

import React from 'react';
import { useAuth } from '@clerk/nextjs';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api';

interface CropCatalogItem {
  id: string;
  crop_code: string;
  name: string;
  category: string;
  expected_cycle_days: number;
  standard_yield_kg_per_ha: number;
}

interface PlantingCycle {
  id: string;
  farm_plot_id: string;
  crop_name: string;
  season_name: string;
  variety: string;
  planted_area_ha: number;
  expected_yield_kg: number;
  status: string;
}

export default function CropsPage() {
  const { getToken } = useAuth();

  const { data: catalog = [] } = useQuery({
    queryKey: ['crop-catalog'],
    queryFn: async () => apiFetch<CropCatalogItem[]>('/crops/catalog', await getToken()),
  });

  const { data: cycles = [] } = useQuery({
    queryKey: ['planting-cycles'],
    queryFn: async () => apiFetch<PlantingCycle[]>('/crops/cycles', await getToken()),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-stone-900">Crop Management & Planting Cycles</h1>
        <p className="text-xs text-stone-500">
          Normalized crop taxonomy, seasonal planting boundaries & yield benchmarks
        </p>
      </div>

      <div className="bg-white rounded-xl border border-stone-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-stone-200 font-bold text-sm">Crop Catalog</div>
        <table className="w-full text-xs text-left">
          <thead className="bg-stone-50 border-b border-stone-200 text-stone-600 uppercase">
            <tr>
              <th className="py-2.5 px-3">Code</th>
              <th className="py-2.5 px-3">Crop Name</th>
              <th className="py-2.5 px-3">Category</th>
              <th className="py-2.5 px-3 text-right">Cycle (Days)</th>
              <th className="py-2.5 px-3 text-right">Benchmark (kg/Ha)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-200">
            {catalog.map((c) => (
              <tr key={c.id}>
                <td className="py-2.5 px-3 font-mono font-bold">{c.crop_code}</td>
                <td className="py-2.5 px-3 font-semibold">{c.name}</td>
                <td className="py-2.5 px-3">{c.category}</td>
                <td className="py-2.5 px-3 text-right font-mono">{c.expected_cycle_days}</td>
                <td className="py-2.5 px-3 text-right font-mono">{c.standard_yield_kg_per_ha}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-white rounded-xl border border-stone-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-stone-200 font-bold text-sm">
          Active Planting Cycles ({cycles.length})
        </div>
        <table className="w-full text-xs text-left">
          <thead className="bg-stone-50 border-b border-stone-200 text-stone-600 uppercase">
            <tr>
              <th className="py-2.5 px-3">Season</th>
              <th className="py-2.5 px-3">Crop</th>
              <th className="py-2.5 px-3">Variety</th>
              <th className="py-2.5 px-3">Plot ID</th>
              <th className="py-2.5 px-3 text-right">Planted Ha</th>
              <th className="py-2.5 px-3 text-right">Expected Yield (kg)</th>
              <th className="py-2.5 px-3">Stage</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-200">
            {cycles.map((cy) => (
              <tr key={cy.id}>
                <td className="py-2.5 px-3 font-semibold">{cy.season_name}</td>
                <td className="py-2.5 px-3">{cy.crop_name}</td>
                <td className="py-2.5 px-3">{cy.variety}</td>
                <td className="py-2.5 px-3 font-mono">{cy.farm_plot_id}</td>
                <td className="py-2.5 px-3 text-right font-mono">{cy.planted_area_ha.toFixed(2)}</td>
                <td className="py-2.5 px-3 text-right font-mono">{cy.expected_yield_kg}</td>
                <td className="py-2.5 px-3">{cy.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
