'use client';

import React, { useState } from 'react';
import { useAuth } from '@clerk/nextjs';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch, ApiSyncConflict } from '@/lib/api';
import { GitCompare, Check, X, GitMerge } from 'lucide-react';

export default function SupervisorConflictsPage() {
  const { getToken } = useAuth();
  const queryClient = useQueryClient();
  const [selectedSources, setSelectedSources] = useState<
    Record<string, Record<string, 'server' | 'client'>>
  >({});
  const [notesByConflict, setNotesByConflict] = useState<Record<string, string>>({});
  const [statusFilter, setStatusFilter] = useState('PENDING_SUPERVISOR_REVIEW');

  const { data: conflicts = [], isLoading } = useQuery({
    queryKey: ['sync-conflicts', statusFilter],
    queryFn: async () => {
      const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';
      return apiFetch<ApiSyncConflict[]>(`/sync/conflicts${qs}`, await getToken());
    },
  });

  const resolveMutation = useMutation({
    mutationFn: async ({
      conflictId,
      decision,
      mergedFields,
      notes,
    }: {
      conflictId: string;
      decision: 'KEEP_SERVER' | 'ACCEPT_CLIENT' | 'MERGE';
      mergedFields?: Record<string, unknown>;
      notes: string;
    }) =>
      apiFetch(`/sync/conflicts/${conflictId}/resolve`, await getToken(), {
        method: 'POST',
        body: JSON.stringify({
          decision,
          merged_fields: mergedFields,
          resolution_notes: notes,
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sync-conflicts'] });
      queryClient.invalidateQueries({ queryKey: ['pending-conflicts-count'] });
    },
  });

  const setFieldChoice = (conflictId: string, field: string, source: 'server' | 'client') => {
    setSelectedSources((prev) => ({
      ...prev,
      [conflictId]: {
        ...(prev[conflictId] || {}),
        [field]: source,
      },
    }));
  };

  const handleMerge = (conflict: ApiSyncConflict) => {
    const fieldSelections = selectedSources[conflict.id] || {};
    const merged: Record<string, unknown> = {};
    for (const field of conflict.conflicting_fields) {
      const choice = fieldSelections[field] || 'server';
      merged[field] =
        choice === 'client'
          ? conflict.client_snapshot[field]
          : conflict.server_snapshot[field];
    }
    const notes =
      notesByConflict[conflict.id]?.trim() ||
      'Supervisor performed field-by-field merge review.';
    resolveMutation.mutate({
      conflictId: conflict.id,
      decision: 'MERGE',
      mergedFields: merged,
      notes,
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-stone-900">
            Supervisor Conflict Resolution Queue
          </h1>
          <p className="text-xs text-stone-500">
            Server-Wins protection retains verified DB records when offline mobile edits collide. Supervisors compare both versions and decide which record is stored.
          </p>
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="bg-white border border-stone-200 rounded-lg px-3 py-2 text-xs font-semibold"
        >
          <option value="PENDING_SUPERVISOR_REVIEW">Pending Review</option>
          <option value="">All Conflicts</option>
        </select>
      </div>

      {isLoading ? (
        <div className="bg-white rounded-xl border border-stone-200 p-8 text-center text-xs text-stone-500">
          Loading sync conflict queue...
        </div>
      ) : conflicts.length === 0 ? (
        <div className="bg-white rounded-xl border border-stone-200 p-10 text-center space-y-2">
          <GitCompare className="w-8 h-8 text-emerald-700 mx-auto" />
          <div className="text-sm font-bold text-stone-900">Zero Conflicts in Queue</div>
          <p className="text-xs text-stone-500">
            No farmer or farm plot conflicts require supervisor action right now.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {conflicts.map((c) => {
            const choices = selectedSources[c.id] || {};
            const note = notesByConflict[c.id] || '';
            const isPending = c.status === 'PENDING_SUPERVISOR_REVIEW';

            return (
              <div
                key={c.id}
                className="bg-white rounded-xl border border-amber-300 shadow-xs p-5 space-y-4 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-3">
                  <div>
                    <span className="font-mono text-[11px] font-bold uppercase px-2 py-0.5 rounded bg-amber-100 text-amber-900">
                      {c.entity_type} • Server v{c.server_version} vs Offline Base v
                      {c.client_base_version}
                    </span>
                    <h2 className="text-base font-bold text-stone-900 mt-1">{c.entity_label}</h2>
                    <p className="text-stone-500">
                      Submitted by {c.submitted_by_name} • LGA: {c.lga}
                    </p>
                  </div>

                  <span className="px-2.5 py-1 rounded-full bg-stone-100 font-bold text-stone-700">
                    {c.status}
                  </span>
                </div>

                {/* Side-by-Side Field Diff Table */}
                <table className="w-full text-left border border-stone-200 rounded-lg overflow-hidden">
                  <thead className="bg-stone-50 border-b border-stone-200 text-stone-600 uppercase text-[11px]">
                    <tr>
                      <th className="py-2 px-3">Field</th>
                      <th className="py-2 px-3">Current Server Value (Retained)</th>
                      <th className="py-2 px-3">Incoming Mobile Offline Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200">
                    {c.conflicting_fields.map((field) => {
                      const picked = choices[field] || 'server';
                      return (
                        <tr key={field}>
                          <td className="py-2.5 px-3 font-mono font-bold text-stone-800">{field}</td>
                          <td className="py-2.5 px-3">
                            <label className="flex items-start gap-2 cursor-pointer">
                              {isPending && (
                                <input
                                  type="radio"
                                  name={`${c.id}-${field}`}
                                  checked={picked === 'server'}
                                  onChange={() => setFieldChoice(c.id, field, 'server')}
                                />
                              )}
                              <span className="font-mono text-stone-900">
                                {JSON.stringify(c.server_snapshot[field])}
                              </span>
                            </label>
                          </td>
                          <td className="py-2.5 px-3">
                            <label className="flex items-start gap-2 cursor-pointer">
                              {isPending && (
                                <input
                                  type="radio"
                                  name={`${c.id}-${field}`}
                                  checked={picked === 'client'}
                                  onChange={() => setFieldChoice(c.id, field, 'client')}
                                />
                              )}
                              <span className="font-mono text-emerald-900 font-semibold">
                                {JSON.stringify(c.client_snapshot[field])}
                              </span>
                            </label>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                {isPending ? (
                  <div className="space-y-3 pt-1">
                    <input
                      type="text"
                      value={note}
                      onChange={(e) =>
                        setNotesByConflict((prev) => ({ ...prev, [c.id]: e.target.value }))
                      }
                      placeholder="Supervisor decision justification (audited)..."
                      className="w-full px-3 py-2 border border-stone-200 rounded-lg text-xs"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          resolveMutation.mutate({
                            conflictId: c.id,
                            decision: 'KEEP_SERVER',
                            notes:
                              note.trim() || 'Supervisor retained verified server database record.',
                          })
                        }
                        className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-stone-800 text-white font-bold hover:bg-stone-900"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Keep Server Record</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          resolveMutation.mutate({
                            conflictId: c.id,
                            decision: 'ACCEPT_CLIENT',
                            notes:
                              note.trim() || 'Supervisor accepted field officer offline payload.',
                          })
                        }
                        className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 text-white font-bold hover:bg-emerald-800"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Accept Mobile Record</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleMerge(c)}
                        className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-600 text-white font-bold hover:bg-amber-700"
                      >
                        <GitMerge className="w-3.5 h-3.5" />
                        <span>Apply Selected Field Merge</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="text-stone-600 bg-stone-50 rounded-lg p-2.5 border border-stone-200">
                    Resolved by <strong>{c.resolved_by_name}</strong>: {c.resolution_notes}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
