import React, { useEffect } from 'react';
import { Stack } from 'expo-router';
import { ClerkProvider } from '@clerk/clerk-expo';
import * as SecureStore from 'expo-secure-store';
import * as Network from 'expo-network';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getMobileDb } from '../src/db/sqlite';
import { useAppStore } from '../src/store/useAppStore';

const queryClient = new QueryClient();

const tokenCache = {
  async getToken(key: string) {
    try {
      return await SecureStore.getItemAsync(key);
    } catch {
      return null;
    }
  },
  async saveToken(key: string, value: string) {
    try {
      await SecureStore.setItemAsync(key, value);
    } catch {
      // Ignore secure store errors in unsupported previews
    }
  },
};

export default function RootLayout() {
  const setOnline = useAppStore((s) => s.setOnline);
  const setSyncStats = useAppStore((s) => s.setSyncStats);

  useEffect(() => {
    let mounted = true;
    async function bootstrap() {
      const db = await getMobileDb();
      const outboxRow = await db.getFirstAsync<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM sync_outbox WHERE status IN ('queued', 'failed')`
      );
      const conflictRow = await db.getFirstAsync<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM sync_outbox WHERE status = 'conflict'`
      );
      const mediaRow = await db.getFirstAsync<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM media_upload_queue WHERE status = 'pending'`
      );
      if (mounted) {
        setSyncStats({
          pendingOutboxCount: outboxRow?.cnt || 0,
          conflictCount: conflictRow?.cnt || 0,
          pendingMediaCount: mediaRow?.cnt || 0,
        });
      }

      const net = await Network.getNetworkStateAsync();
      if (mounted) {
        setOnline(Boolean(net.isConnected && net.isInternetReachable !== false));
      }
    }
    bootstrap();
    return () => {
      mounted = false;
    };
  }, [setOnline, setSyncStats]);

  const publishableKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY || 'pk_test_placeholder';

  return (
    <ClerkProvider publishableKey={publishableKey} tokenCache={tokenCache}>
      <QueryClientProvider client={queryClient}>
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="farmer/register" options={{ headerShown: true, title: 'Enroll Farmer' }} />
          <Stack.Screen
            name="conflicts/index"
            options={{ headerShown: true, title: 'Supervisor Conflict Review' }}
          />
        </Stack>
      </QueryClientProvider>
    </ClerkProvider>
  );
}
