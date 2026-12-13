import React from 'react';
import type { Metadata } from 'next';
import { Providers } from '@/components/Providers';
import { AdminShell } from '@/components/AdminShell';
import './globals.css';

export const metadata: Metadata = {
  title: 'Glean Agro Operations — Enterprise Admin',
  description:
    'Agricultural Operations Management System for farmer registry, PostGIS farm mapping, crop cycles, monitoring, and traceable inventory.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>
          <AdminShell>{children}</AdminShell>
        </Providers>
      </body>
    </html>
  );
}
