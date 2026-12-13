import React, { useState, useCallback } from 'react';
import { View, Text, ScrollView, Pressable, RefreshControl } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useAuth } from '@clerk/clerk-expo';
import {
  RefreshCw,
  Wifi,
  WifiOff,
  AlertTriangle,
  UserPlus,
  MapPin,
  ClipboardCheck,
} from 'lucide-react-native';
import { getMobileDb } from '../../src/db/sqlite';
import { runBidirectionalSync } from '../../src/services/syncEngine';
import { useAppStore } from '../../src/store/useAppStore';

export default function MobileDashboardScreen() {
  const router = useRouter();
  const { getToken } = useAuth();
  const {
    isOnline,
    isSyncing,
    pendingOutboxCount,
    pendingMediaCount,
    conflictCount,
    lastSyncedAt,
    setIsSyncing,
    setSyncStats,
  } = useAppStore();

  const [counts, setCounts] = useState({ farmers: 0, plots: 0, visits: 0 });
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const loadLocalStats = useCallback(async () => {
    const db = await getMobileDb();
    const f = await db.getFirstAsync<{ c: number }>(`SELECT COUNT(*) AS c FROM farmers`);
    const p = await db.getFirstAsync<{ c: number }>(`SELECT COUNT(*) AS c FROM farm_plots`);
    const m = await db.getFirstAsync<{ c: number }>(`SELECT COUNT(*) AS c FROM monitoring_logs`);
    const outbox = await db.getFirstAsync<{ c: number }>(
      `SELECT COUNT(*) AS c FROM sync_outbox WHERE status IN ('queued', 'failed')`
    );
    const conflicts = await db.getFirstAsync<{ c: number }>(
      `SELECT COUNT(*) AS c FROM sync_outbox WHERE status = 'conflict'`
    );
    const media = await db.getFirstAsync<{ c: number }>(
      `SELECT COUNT(*) AS c FROM media_upload_queue WHERE status = 'pending'`
    );

    setCounts({ farmers: f?.c || 0, plots: p?.c || 0, visits: m?.c || 0 });
    setSyncStats({
      pendingOutboxCount: outbox?.c || 0,
      conflictCount: conflicts?.c || 0,
      pendingMediaCount: media?.c || 0,
    });
  }, [setSyncStats]);

  useFocusEffect(
    useCallback(() => {
      loadLocalStats();
    }, [loadLocalStats])
  );

  const handleSyncNow = async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    setSyncMessage(null);
    try {
      const token = (await getToken()) || '';
      const summary = await runBidirectionalSync(token, 'expo-mobile-device');
      setSyncStats({
        pendingOutboxCount: 0,
        pendingMediaCount: 0,
        conflictCount: summary.conflicts,
        lastSyncedAt: new Date().toISOString(),
      });
      await loadLocalStats();
      setSyncMessage(
        `Synced: ${summary.applied} applied, ${summary.conflicts} conflict(s) queued for supervisor, ${summary.mediaUploaded} photo(s) uploaded.`
      );
    } catch (err: any) {
      setSyncMessage(err?.message || 'Sync failed. Offline records remain safely queued.');
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <ScrollView
      className="flex-1 bg-stone-100 p-4"
      refreshControl={<RefreshControl refreshing={isSyncing} onRefresh={handleSyncNow} />}
    >
      {/* Connectivity & Sync Header */}
      <View className="bg-white rounded-2xl p-4 border border-stone-200 mb-4">
        <View className="flex-row items-center justify-between mb-2">
          <View className="flex-row items-center gap-2">
            {isOnline ? (
              <Wifi size={18} color="#047857" />
            ) : (
              <WifiOff size={18} color="#d97706" />
            )}
            <Text className="font-bold text-stone-900 text-sm">
              {isOnline ? 'Online — Sync Ready' : 'Offline Mode (SQLite Active)'}
            </Text>
          </View>
          <Pressable
            onPress={handleSyncNow}
            className="bg-emerald-800 px-3 py-1.5 rounded-lg flex-row items-center gap-1.5"
          >
            <RefreshCw size={14} color="#ffffff" />
            <Text className="text-white text-xs font-bold">
              {isSyncing ? 'Syncing...' : 'Sync Now'}
            </Text>
          </Pressable>
        </View>

        <Text className="text-xs text-stone-600">
          Queued mutations: {pendingOutboxCount} • Pending photos: {pendingMediaCount}
          {lastSyncedAt ? ` • Last sync: ${new Date(lastSyncedAt).toLocaleTimeString()}` : ''}
        </Text>
        {syncMessage && (
          <Text className="text-xs text-emerald-800 mt-2 font-medium">{syncMessage}</Text>
        )}
      </View>

      {/* Supervisor Conflict Alert */}
      {conflictCount > 0 && (
        <Pressable
          onPress={() => router.push('/conflicts')}
          className="bg-amber-50 border border-amber-300 rounded-2xl p-4 mb-4 flex-row items-center justify-between"
        >
          <View className="flex-row items-center gap-2.5 flex-1">
            <AlertTriangle size={20} color="#b45309" />
            <View className="flex-1">
              <Text className="font-bold text-amber-900 text-sm">
                {conflictCount} Record Conflict(s) Awaiting Supervisor Review
              </Text>
              <Text className="text-xs text-amber-800">
                Server version kept. Tap to inspect and resolve side-by-side.
              </Text>
            </View>
          </View>
        </Pressable>
      )}

      {/* KPI Grid */}
      <View className="flex-row gap-3 mb-4">
        <View className="flex-1 bg-white rounded-2xl p-4 border border-stone-200">
          <Text className="text-xs text-stone-500 font-semibold">LOCAL FARMERS</Text>
          <Text className="text-2xl font-bold text-stone-900 mt-1">{counts.farmers}</Text>
        </View>
        <View className="flex-1 bg-white rounded-2xl p-4 border border-stone-200">
          <Text className="text-xs text-stone-500 font-semibold">MAPPED PLOTS</Text>
          <Text className="text-2xl font-bold text-emerald-800 mt-1">{counts.plots}</Text>
        </View>
        <View className="flex-1 bg-white rounded-2xl p-4 border border-stone-200">
          <Text className="text-xs text-stone-500 font-semibold">FIELD VISITS</Text>
          <Text className="text-2xl font-bold text-stone-900 mt-1">{counts.visits}</Text>
        </View>
      </View>

      {/* Quick Field Actions */}
      <Text className="text-xs font-bold uppercase tracking-wider text-stone-500 mb-2">
        Field Workflows
      </Text>
      <View className="gap-3">
        <Pressable
          onPress={() => router.push('/farmer/register')}
          className="bg-emerald-800 rounded-2xl p-4 flex-row items-center gap-3"
        >
          <UserPlus size={22} color="#ffffff" />
          <View>
            <Text className="text-white font-bold text-sm">Enroll New Farmer (Offline Ready)</Text>
            <Text className="text-emerald-100 text-xs">
              1 Group assignment, LGA Hub lock, camera KYC & GPS
            </Text>
          </View>
        </Pressable>

        <Pressable
          onPress={() => router.push('/(tabs)/maps')}
          className="bg-white border border-stone-200 rounded-2xl p-4 flex-row items-center gap-3"
        >
          <MapPin size={22} color="#1b4332" />
          <View>
            <Text className="text-stone-900 font-bold text-sm">Walk & Map Farm Boundary</Text>
            <Text className="text-stone-500 text-xs">
              Capture GPS polygon corners and compute hectares
            </Text>
          </View>
        </Pressable>

        <Pressable
          onPress={() => router.push('/(tabs)/monitoring')}
          className="bg-white border border-stone-200 rounded-2xl p-4 flex-row items-center gap-3"
        >
          <ClipboardCheck size={22} color="#1b4332" />
          <View>
            <Text className="text-stone-900 font-bold text-sm">Log Crop Inspection</Text>
            <Text className="text-stone-500 text-xs">
              Pest severity, soil moisture, yield estimate & field photo
            </Text>
          </View>
        </Pressable>
      </View>
    </ScrollView>
  );
}
