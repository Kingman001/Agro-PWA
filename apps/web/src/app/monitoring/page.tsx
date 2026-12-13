'use client';

import React from 'react';
import { useAuth } from '@clerk/nextjs';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api';

interface MonitoringLog {
  id: string;
  log_number: string;
  farm_plot_id: string;
  officer_name: string;
  visit_date: string;
  crop_stage: string;
  pest_severity: string;
  soil_moisture: string;
  estimated_yield_bags: number;
  status: string;
}

export default function MonitoringPage() {
  const { getToken } = useAuth();
  const queryClient = useQueryClient();

  const { data: logs = [] } = useQuery({
    queryKey: ['monitoring-logs'],
    queryFn: async () => apiFetch<MonitoringLog[]>('/monitoring', await getToken()),
  });

  const reviewMutation = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/monitoring/${id}/review`, await getToken(), {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['monitoring-logs'] }),
  });

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-stone-900">Field Monitoring & Agronomic Visits</h1>
        <p className="text-xs text-stone-500">
          GPS-stamped field scout reports, pest alerts & supervisor sign-off
        </p>
      </div>

      <div className="bg-white rounded-xl border border-stone-200 overflow-hidden">
        <table className="w-full text-xs text-left">
          <thead className="bg-stone-100 border-b border-stone-200 text-stone-600 uppercase">
            <tr>
              <th className="py-2.5 px-3">Visit #</th>
              <th className="py-2.5 px-3">Date</th>
              <th className="py-2.5 px-3">Plot ID</th>
              <th className="py-2.5 px-3">Officer</th>
              <th className="py-2.5 px-3">Pest Severity</th>
              <th className="py-2.5 px-3">Moisture</th>
              <th className="py-2.5 px-3 text-right">Est. Bags</th>
              <th className="py-2.5 px-3">Status</th>
              <th className="py-2.5 px-3">Supervisor Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-200">
            {logs.map((l) => (
              <tr key={l.id} className="hover:bg-stone-50">
                <td className="py-2.5 px-3 font-mono font-bold">{l.log_number}</td>
                <td className="py-2.5 px-3">{l.visit_date}</td>
                <td className="py-2.5 px-3 font-mono">{l.farm_plot_id}</td>
                <td className="py-2.5 px-3">{l.officer_name}</td>
                <td className="py-2.5 px-3 font-semibold">{l.pest_severity}</td>
                <td className="py-2.5 px-3">{l.soil_moisture}</td>
                <td className="py-2.5 px-3 text-right font-mono">{l.estimated_yield_bags}</td>
                <td className="py-2.5 px-3 font-semibold">{l.status}</td>
                <td className="py-2.5 px-3">
                  <button
                    type="button"
                    onClick={() => reviewMutation.mutate({ id: l.id, status: 'Reviewed' })}
                    className="px-2.5 py-1 rounded bg-emerald-700 text-white text-[11px] font-semibold hover:bg-emerald-800"
                  >
                    Mark Reviewed
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
