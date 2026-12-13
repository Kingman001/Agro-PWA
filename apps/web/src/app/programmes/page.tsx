'use client';

import React from 'react';
import { useAuth } from '@clerk/nextjs';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api';

interface Programme {
  id: string;
  programme_code: string;
  name: string;
  season: string;
  sponsor: string;
  target_crops: string[];
  input_package_summary: string;
  expected_offtake_price_per_kg_ngn: number | null;
  status: string;
}

export default function ProgrammesPage() {
  const { getToken } = useAuth();
  const { data: programmes = [] } = useQuery({
    queryKey: ['programmes'],
    queryFn: async () => apiFetch<Programme[]>('/programmes', await getToken()),
  });

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-stone-900">Agricultural Programmes</h1>
        <p className="text-xs text-stone-500">
          Outgrower input financing schemes, seasonal crop packages & guaranteed offtake contracts
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {programmes.map((p) => (
          <div key={p.id} className="bg-white rounded-xl border border-stone-200 p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-mono font-bold text-emerald-800">{p.programme_code}</span>
              <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 font-bold">
                {p.status}
              </span>
            </div>
            <h2 className="text-sm font-bold text-stone-900">{p.name}</h2>
            <div className="text-stone-600">
              <strong>Season:</strong> {p.season} • <strong>Sponsor:</strong> {p.sponsor}
            </div>
            <div className="text-stone-700">
              <strong>Target Crops:</strong> {p.target_crops.join(', ')}
            </div>
            <div className="text-stone-600">
              <strong>Input Package:</strong> {p.input_package_summary}
            </div>
            {p.expected_offtake_price_per_kg_ngn && (
              <div className="font-mono font-bold text-emerald-900">
                Offtake Price: ₦{p.expected_offtake_price_per_kg_ngn.toLocaleString()} / kg
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
