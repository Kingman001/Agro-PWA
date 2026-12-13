import React, { useState, useCallback } from 'react';
import { View, Text, ScrollView, Pressable, Alert } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '@clerk/clerk-expo';
import { Check, X, GitMerge } from 'lucide-react-native';

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

interface ConflictItem {
  id: string;
  entity_type: string;
  entity_id: string;
  entity_label: string;
  submitted_by_name: string;
  server_version: number;
  client_base_version: number;
  server_snapshot: Record<string, unknown>;
  client_snapshot: Record<string, unknown>;
  conflicting_fields: string[];
  status: string;
}

export default function MobileSupervisorConflictScreen() {
  const { getToken } = useAuth();
  const [conflicts, setConflicts] = useState<ConflictItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadConflicts = useCallback(async () => {
    setLoading(true);
    try {
      const token = (await getToken()) || '';
      const res = await fetch(`${API_BASE}/sync/conflicts?status=PENDING_SUPERVISOR_REVIEW`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setConflicts(await res.json());
      }
    } catch {
      // Offline or unreachable
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useFocusEffect(
    useCallback(() => {
      loadConflicts();
    }, [loadConflicts])
  );

  const resolveConflict = async (
    id: string,
    decision: 'KEEP_SERVER' | 'ACCEPT_CLIENT',
    notes: string
  ) => {
    try {
      const token = (await getToken()) || '';
      const res = await fetch(`${API_BASE}/sync/conflicts/${id}/resolve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ decision, resolution_notes: notes }),
      });
      if (!res.ok) {
        const err = await res.json();
        Alert.alert('Resolution Failed', err.detail || 'Only Field Supervisors can resolve conflicts.');
        return;
      }
      await loadConflicts();
      Alert.alert('Conflict Resolved', `Applied decision: ${decision}`);
    } catch (err: any) {
      Alert.alert('Network Error', err?.message || 'Unable to reach server.');
    }
  };

  return (
    <ScrollView className="flex-1 bg-stone-100 p-4">
      <Text className="text-xs text-stone-600 mb-3">
        Server-Wins policy preserves live records when offline edits arrive against an older version. Supervisors decide which values are persisted.
      </Text>

      {loading ? (
        <Text className="text-sm text-stone-500">Loading pending conflicts...</Text>
      ) : conflicts.length === 0 ? (
        <View className="bg-white rounded-2xl p-6 border border-stone-200 items-center">
          <GitMerge size={28} color="#047857" />
          <Text className="text-sm font-bold text-stone-900 mt-2">No Pending Conflicts</Text>
          <Text className="text-xs text-stone-500 mt-1">All farmer and farm records are clean.</Text>
        </View>
      ) : (
        conflicts.map((c) => (
          <View key={c.id} className="bg-white rounded-2xl p-4 border border-amber-300 mb-3">
            <Text className="text-xs font-mono font-bold text-amber-800 uppercase">
              {c.entity_type} • Server v{c.server_version} vs Mobile base v{c.client_base_version}
            </Text>
            <Text className="text-base font-bold text-stone-900 mt-0.5">{c.entity_label}</Text>
            <Text className="text-xs text-stone-500 mb-3">
              Submitted offline by {c.submitted_by_name}
            </Text>

            {c.conflicting_fields.map((field) => (
              <View key={field} className="bg-stone-50 rounded-xl p-2.5 border border-stone-200 mb-2">
                <Text className="text-[11px] font-bold text-stone-500 uppercase">{field}</Text>
                <Text className="text-xs text-stone-900 mt-0.5">
                  Server: {JSON.stringify(c.server_snapshot[field])}
                </Text>
                <Text className="text-xs text-emerald-800 mt-0.5 font-semibold">
                  Mobile: {JSON.stringify(c.client_snapshot[field])}
                </Text>
              </View>
            ))}

            <View className="flex-row gap-2 mt-2">
              <Pressable
                onPress={() =>
                  resolveConflict(c.id, 'KEEP_SERVER', 'Supervisor kept verified server record.')
                }
                className="flex-1 bg-stone-800 py-2.5 rounded-xl flex-row items-center justify-center gap-1"
              >
                <X size={14} color="#ffffff" />
                <Text className="text-white text-xs font-bold">Keep Server</Text>
              </Pressable>
              <Pressable
                onPress={() =>
                  resolveConflict(c.id, 'ACCEPT_CLIENT', 'Supervisor accepted offline mobile update.')
                }
                className="flex-1 bg-emerald-700 py-2.5 rounded-xl flex-row items-center justify-center gap-1"
              >
                <Check size={14} color="#ffffff" />
                <Text className="text-white text-xs font-bold">Accept Mobile</Text>
              </Pressable>
            </View>
          </View>
        ))
      )}
    </ScrollView>
  );
}
