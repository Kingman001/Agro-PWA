'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { UserButton } from '@clerk/nextjs';
import {
  LayoutDashboard,
  Users,
  MapPin,
  Sprout,
  ClipboardCheck,
  Warehouse,
  Award,
  GitCompare,
  BarChart3,
} from 'lucide-react';

const NAV_LINKS = [
  { href: '/', label: 'Operations Dashboard', icon: LayoutDashboard },
  { href: '/farmers', label: 'Farmer Registry', icon: Users },
  { href: '/maps', label: 'Farm Maps & GIS', icon: MapPin },
  { href: '/crops', label: 'Crop Management', icon: Sprout },
  { href: '/monitoring', label: 'Field Monitoring', icon: ClipboardCheck },
  { href: '/warehouse', label: 'Warehouse Ledger', icon: Warehouse },
  { href: '/programmes', label: 'Programmes', icon: Award },
  { href: '/conflicts', label: 'Supervisor Conflicts', icon: GitCompare },
  { href: '/reports', label: 'Reports & Audit', icon: BarChart3 },
];

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen bg-stone-100 flex flex-col text-stone-900">
      <header className="bg-emerald-950 text-white px-6 py-3 flex items-center justify-between border-b border-emerald-900">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-emerald-700 flex items-center justify-center">
            <Sprout className="w-5 h-5 text-emerald-100" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight">Glean Agro Operations</div>
            <div className="text-[11px] text-emerald-300">
              Enterprise AMS • PostGIS + Clerk RBAC + Ledger
            </div>
          </div>
        </div>
        <UserButton />
      </header>

      <div className="flex-1 flex">
        <aside className="w-64 bg-white border-r border-stone-200 p-3 space-y-1 hidden md:block">
          {NAV_LINKS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-semibold transition ${
                  active
                    ? 'bg-emerald-800 text-white'
                    : 'text-stone-700 hover:bg-stone-100'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </aside>

        <main className="flex-1 p-6 overflow-y-auto">
          <div className="max-w-7xl mx-auto">{children}</div>
        </main>
      </div>
    </div>
  );
}
