import { create } from 'zustand';

export type MobileUserRole =
  | 'Administrator'
  | 'Field Officer'
  | 'Field Supervisor'
  | 'Registration Officer'
  | 'Warehouse Officer'
  | 'Management Viewer';

interface MobileSessionState {
  isOnline: boolean;
  isSyncing: boolean;
  pendingOutboxCount: number;
  pendingMediaCount: number;
  conflictCount: number;
  lastSyncedAt: string | null;
  currentRole: MobileUserRole;
  hubId: string | null;
  setOnline: (online: boolean) => void;
  setSyncStats: (stats: {
    pendingOutboxCount: number;
    pendingMediaCount: number;
    conflictCount: number;
    lastSyncedAt?: string | null;
  }) => void;
  setIsSyncing: (syncing: boolean) => void;
  setProfileContext: (role: MobileUserRole, hubId: string | null) => void;
}

export const useAppStore = create<MobileSessionState>((set) => ({
  isOnline: true,
  isSyncing: false,
  pendingOutboxCount: 0,
  pendingMediaCount: 0,
  conflictCount: 0,
  lastSyncedAt: null,
  currentRole: 'Field Officer',
  hubId: null,
  setOnline: (isOnline) => set({ isOnline }),
  setSyncStats: (stats) =>
    set((prev) => ({
      pendingOutboxCount: stats.pendingOutboxCount,
      pendingMediaCount: stats.pendingMediaCount,
      conflictCount: stats.conflictCount,
      lastSyncedAt: stats.lastSyncedAt !== undefined ? stats.lastSyncedAt : prev.lastSyncedAt,
    })),
  setIsSyncing: (isSyncing) => set({ isSyncing }),
  setProfileContext: (currentRole, hubId) => set({ currentRole, hubId }),
}));
