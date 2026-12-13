'use client';

import React from 'react';
import Link from 'next/link';
import { useAuth } from '@clerk/nextjs';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api';
import { AlertTriangle, Building2, Users, MapPin, GitCompare } from 'lucide-react';

interface HubSummary {
  hub_id: string;
  hub_code: string;
  hub_name: string;
  managed_lgas: string[];
  farmer_count: number;
  active_farmer_count: number;
  plot_count: number;
  mapped_hectares: number;
  monitoring_visits: number;
  action_required_alerts: number;
}

export default function DashboardPage() {
  const { getToken } = useAuth();

  const { data: hubs = [] } = useQuery({
    queryKey: ['hub-summary'],
    queryFn: async () => apiFetch<HubSummary[]>('/reports/hub-summary', await getToken()),
  });

  const { data: pendingConflicts = [] } = useQuery({
    queryKey: ['pending-conflicts-count'],
    queryFn: async () =>
      apiFetch<Array<{ id: string }>>(
        '/sync/conflicts?status=PENDING_SUPERVISOR_REVIEW',
        await getToken()
      ),
  });

  const totals = hubs.reduce(
    (acc, h) => ({
      farmers: acc.farmers + h.farmer_count,
      plots: acc.plots + h.plot_count,
      hectares: acc.hectares + h.mapped_hectares,
      alerts: acc.alerts + h.action_required_alerts,
    }),
    { farmers: 0, plots: 0, hectares: 0, alerts: 0 }
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-stone-900">Operations Control Tower</h1>
          <p className="text-xs text-stone-500">
            Live PostgreSQL + PostGIS telemetry across Nigerian Glean Agro Hubs
          </p>
        </div>

        {pendingConflicts.length > 0 && (
          <Link
            href="/conflicts"
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-100 border border-amber-300 text-amber-900 text-xs font-bold hover:bg-amber-200 transition"
          >
            <GitCompare className="w-4 h-4" />
            <span>{pendingConflicts.length} Sync Conflict(s) Awaiting Supervisor Review</span>
          </Link>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <div className="flex items-center justify-between text-xs text-stone-500 font-semibold">
            <span>REGISTERED FARMERS</span>
            <Users className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="text-2xl font-bold mt-2">{totals.farmers}</div>
        </div>

        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <div className="flex items-center justify-between text-xs text-stone-500 font-semibold">
            <span>MAPPED PLOTS</span>
            <MapPin className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="text-2xl font-bold mt-2">
            {totals.plots}{' '}
            <span className="text-xs font-normal text-stone-500">
              ({totals.hectares.toFixed(1)} Ha)
            </span>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <div className="flex items-center justify-between text-xs text-stone-500 font-semibold">
            <span>AGRO HUBS</span>
            <Building2 className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="text-2xl font-bold mt-2">{hubs.length}</div>
        </div>

        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <div className="flex items-center justify-between text-xs text-stone-500 font-semibold">
            <span>PEST / ACTION ALERTS</span>
            <AlertTriangle className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-bold mt-2 text-amber-700">{totals.alerts}</div>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-stone-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-stone-200 font-bold text-sm">
          Regional Agro Hub Performance
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-stone-50 border-b border-stone-200 text-stone-600 uppercase">
              <tr>
                <th className="py-2.5 px-4">Hub</th>
                <th className="py-2.5 px-4">Managed LGAs</th>
                <th className="py-2.5 px-4 text-right">Farmers (Active)</th>
                <th className="py-2.5 px-4 text-right">Mapped Plots</th>
                <th className="py-2.5 px-4 text-right">Total Hectares</th>
                <th className="py-2.5 px-4 text-right">Visits / Alerts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200">
              {hubs.map((h) => (
                <tr key={h.hub_id} className="hover:bg-stone-50">
                  <td className="py-2.5 px-4 font-semibold">
                    {h.hub_name}{' '}
                    <span className="font-mono text-[11px] text-emerald-800">({h.hub_code})</span>
                  </td>
                  <td className="py-2.5 px-4 text-stone-600">{h.managed_lgas.join(', ')}</td>
                  <td className="py-2.5 px-4 text-right font-mono">
                    {h.farmer_count} ({h.active_farmer_count})
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono">{h.plot_count}</td>
                  <td className="py-2.5 px-4 text-right font-mono">{h.mapped_hectares.toFixed(2)} Ha</td>
                  <td className="py-2.5 px-4 text-right font-mono">
                    {h.monitoring_visits} /{' '}
                    <span className="text-amber-700 font-bold">{h.action_required_alerts}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
