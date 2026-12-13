'use client';

import React, { useState } from 'react';
import { useAuth } from '@clerk/nextjs';
import { useQuery } from '@tanstack/react-query';
import { apiFetch, ApiFarmer } from '@/lib/api';
import { Search, Phone, Download, SlidersHorizontal } from 'lucide-react';

export default function FarmersPage() {
  const { getToken } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');

  const { data: farmers = [], isLoading } = useQuery({
    queryKey: ['farmers', searchQuery, statusFilter],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      return apiFetch<ApiFarmer[]>(`/farmers?${params.toString()}`, await getToken());
    },
  });

  const handleCallFarmer = async (farmer: ApiFarmer) => {
    try {
      await apiFetch('/monitoring/calls', await getToken(), {
        method: 'POST',
        body: JSON.stringify({
          recipient_name: farmer.full_name,
          recipient_role: 'Farmer',
          phone: farmer.phone,
          farmer_id: farmer.id,
          notes: 'Initiated call from Web Admin Registry',
        }),
      });
    } catch {
      // Proceed to tel link even if audit fails
    }
    window.location.href = `tel:${farmer.phone.replace(/[^+\d]/g, '')}`;
  };

  const handleExportCsv = () => {
    const headers = [
      'RegNo',
      'FullName',
      'Phone',
      'Community',
      'LGA',
      'HubId',
      'FarmerGroupId',
      'Crops',
      'AreaHa',
      'Status',
    ];
    const rows = farmers.map((f) => [
      f.registration_number,
      f.full_name,
      f.phone,
      f.community,
      f.lga,
      f.hub_id,
      f.farmer_group_id,
      f.crops.join('; '),
      String(f.farm_size_estimate_ha),
      f.status,
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'glean-agro-farmers.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-stone-900">Farmer Registry</h1>
          <p className="text-xs text-stone-500">
            Strictly 1 Farmer Group per farmer • LGA-locked Agro Hub governance • Multi-crop tracking
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-200 bg-white text-xs font-semibold hover:bg-stone-50"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export CSV</span>
        </button>
      </div>

      {/* Full-Text Search & Active/Inactive Quick Filter */}
      <div className="bg-white rounded-xl border border-stone-200 p-3.5 flex flex-col sm:flex-row gap-3 text-xs">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by farmer name, registration ID (GA-NG-...), farmer group ID/code (GRP-...), or community..."
            className="w-full pl-9 pr-3 py-2 bg-stone-50 border border-stone-200 rounded-lg focus:bg-white focus:outline-none focus:ring-1 focus:ring-emerald-600"
          />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-700" />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE')}
            className="bg-stone-50 border border-stone-200 rounded-lg px-3 py-2 font-semibold"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active Only</option>
            <option value="INACTIVE">Inactive (Pending / Suspended)</option>
          </select>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-stone-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-stone-100 border-b border-stone-200 text-stone-600 uppercase">
              <tr>
                <th className="py-2.5 px-3">Reg No.</th>
                <th className="py-2.5 px-3">Farmer</th>
                <th className="py-2.5 px-3">Community / LGA</th>
                <th className="py-2.5 px-3">Group ID</th>
                <th className="py-2.5 px-3">Crops</th>
                <th className="py-2.5 px-3 text-right">Area (Ha)</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-center">Call</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200">
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-stone-500">
                    Loading farmer registry...
                  </td>
                </tr>
              ) : farmers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-stone-500">
                    No farmers matched your search or status filter.
                  </td>
                </tr>
              ) : (
                farmers.map((f) => (
                  <tr key={f.id} className="hover:bg-stone-50">
                    <td className="py-2.5 px-3 font-mono font-bold">{f.registration_number}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-stone-900">{f.full_name}</div>
                      <div className="text-[11px] text-stone-500 font-mono">{f.phone}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div>{f.community}</div>
                      <div className="text-[11px] text-stone-500">{f.lga}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-emerald-800">{f.farmer_group_id}</td>
                    <td className="py-2.5 px-3">{f.crops.join(', ')}</td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold">
                      {f.farm_size_estimate_ha.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          f.status === 'Active'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border border-amber-200'
                        }`}
                      >
                        {f.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => handleCallFarmer(f)}
                        className="p-1.5 rounded bg-emerald-50 text-emerald-800 hover:bg-emerald-700 hover:text-white transition"
                        title={`Call ${f.full_name}`}
                      >
                        <Phone className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
