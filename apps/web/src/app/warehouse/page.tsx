'use client';

import React from 'react';
import { useAuth } from '@clerk/nextjs';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api';

interface StockBalance {
  item_id: string;
  item_code: string;
  item_name: string;
  category: string;
  unit_of_measure: string;
  total_receipts: number;
  total_issues: number;
  total_dispatches: number;
  total_returns: number;
  total_adjustments: number;
  current_stock: number;
  reorder_level: number;
  status: string;
}

interface StockTransaction {
  id: string;
  transaction_number: string;
  transaction_type: string;
  adjustment_direction: string | null;
  quantity: number;
  unit_of_measure: string;
  reference_doc: string;
  source_destination: string;
  authorized_by: string;
  running_balance_after: number;
  timestamp: string;
}

export default function WarehousePage() {
  const { getToken } = useAuth();

  const { data: balances = [] } = useQuery({
    queryKey: ['warehouse-balances'],
    queryFn: async () => apiFetch<StockBalance[]>('/inventory/balances', await getToken()),
  });

  const { data: transactions = [] } = useQuery({
    queryKey: ['warehouse-transactions'],
    queryFn: async () => apiFetch<StockTransaction[]>('/inventory/transactions', await getToken()),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-stone-900">Warehouse & Traceable Inventory Ledger</h1>
        <p className="text-xs text-stone-500">
          Append-only PostgreSQL ledger with SELECT FOR UPDATE concurrency protection and idempotency keys
        </p>
      </div>

      <div className="bg-white rounded-xl border border-stone-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-stone-200 font-bold text-sm">
          Computed Ledger Balances (Derived — Never Manually Editable)
        </div>
        <table className="w-full text-xs text-left">
          <thead className="bg-stone-50 border-b border-stone-200 text-stone-600 uppercase">
            <tr>
              <th className="py-2.5 px-3">Code</th>
              <th className="py-2.5 px-3">Item</th>
              <th className="py-2.5 px-3">Category</th>
              <th className="py-2.5 px-3 text-right">Receipts</th>
              <th className="py-2.5 px-3 text-right">Issues / Disp.</th>
              <th className="py-2.5 px-3 text-right">Current Stock</th>
              <th className="py-2.5 px-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-200">
            {balances.map((b) => (
              <tr key={b.item_id}>
                <td className="py-2.5 px-3 font-mono font-bold">{b.item_code}</td>
                <td className="py-2.5 px-3 font-semibold">{b.item_name}</td>
                <td className="py-2.5 px-3">{b.category}</td>
                <td className="py-2.5 px-3 text-right font-mono">{b.total_receipts}</td>
                <td className="py-2.5 px-3 text-right font-mono">
                  {b.total_issues + b.total_dispatches}
                </td>
                <td className="py-2.5 px-3 text-right font-mono font-bold">
                  {b.current_stock} {b.unit_of_measure.split(' ')[0]}
                </td>
                <td className="py-2.5 px-3 font-semibold">{b.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-white rounded-xl border border-stone-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-stone-200 font-bold text-sm">
          Immutable Stock Transaction Journal
        </div>
        <table className="w-full text-xs text-left">
          <thead className="bg-stone-50 border-b border-stone-200 text-stone-600 uppercase">
            <tr>
              <th className="py-2.5 px-3">Tx #</th>
              <th className="py-2.5 px-3">Type</th>
              <th className="py-2.5 px-3 text-right">Delta</th>
              <th className="py-2.5 px-3">Reference</th>
              <th className="py-2.5 px-3">Source / Destination</th>
              <th className="py-2.5 px-3">Authorized By</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-200">
            {transactions.map((t) => {
              const isPos =
                t.transaction_type === 'RECEIPT' ||
                t.transaction_type === 'RETURN' ||
                (t.transaction_type === 'ADJUSTMENT' && t.adjustment_direction !== 'DECREASE');
              return (
                <tr key={t.id}>
                  <td className="py-2.5 px-3 font-mono font-bold">{t.transaction_number}</td>
                  <td className="py-2.5 px-3 font-semibold">{t.transaction_type}</td>
                  <td className="py-2.5 px-3 text-right font-mono font-bold">
                    {isPos ? `+${t.quantity}` : `-${t.quantity}`}
                  </td>
                  <td className="py-2.5 px-3 font-mono">{t.reference_doc}</td>
                  <td className="py-2.5 px-3">{t.source_destination}</td>
                  <td className="py-2.5 px-3">{t.authorized_by}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
