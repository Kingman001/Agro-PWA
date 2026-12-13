'use client';

import React from 'react';
import { useAuth } from '@clerk/nextjs';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api';

interface AuditEntry {
  id: string;
  timestamp: string;
  actor_name: string;
  actor_role: string;
  action: string;
  target_entity: string;
  target_id: string;
  description: string;
}

export default function ReportsAuditPage() {
  const { getToken } = useAuth();
  const { data: logs = [] } = useQuery({
    queryKey: ['audit-logs'],
    queryFn: async () => apiFetch<AuditEntry[]>('/reports/audit-logs', await getToken()),
  });

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-stone-900">Audit Trail & Governance Reports</h1>
        <p className="text-xs text-stone-500">
          Immutable server-side security and operational event history
        </p>
      </div>

      <div className="bg-white rounded-xl border border-stone-200 overflow-hidden">
        <table className="w-full text-xs text-left">
          <thead className="bg-stone-100 border-b border-stone-200 text-stone-600 uppercase">
            <tr>
              <th className="py-2.5 px-3">Timestamp</th>
              <th className="py-2.5 px-3">Actor</th>
              <th className="py-2.5 px-3">Action</th>
              <th className="py-2.5 px-3">Target</th>
              <th className="py-2.5 px-3">Description</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-200">
            {logs.map((entry) => (
              <tr key={entry.id}>
                <td className="py-2.5 px-3 font-mono text-[11px]">
                  {new Date(entry.timestamp).toLocaleString()}
                </td>
                <td className="py-2.5 px-3">
                  <div className="font-semibold">{entry.actor_name}</div>
                  <div className="text-[11px] text-stone-500">{entry.actor_role}</div>
                </td>
                <td className="py-2.5 px-3 font-mono font-bold text-emerald-800">
                  {entry.action}
                </td>
                <td className="py-2.5 px-3 font-mono">
                  {entry.target_entity} ({entry.target_id})
                </td>
                <td className="py-2.5 px-3 text-stone-700">{entry.description}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
