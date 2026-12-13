import React, { useState, useMemo, useCallback } from 'react';
import { View, Text, TextInput, FlatList, Pressable, Alert } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import * as Linking from 'expo-linking';
import { Search, Phone, Plus, Users } from 'lucide-react-native';
import { getMobileDb, LocalFarmerRow } from '../../src/db/sqlite';

type StatusQuickFilter = 'ALL' | 'ACTIVE' | 'INACTIVE';

export default function MobileFarmersScreen() {
  const router = useRouter();
  const [farmers, setFarmers] = useState<LocalFarmerRow[]>([]);
  const [groupMap, setGroupMap] = useState<Record<string, { code: string; name: string; headName: string; headPhone: string }>>({});
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusQuickFilter>('ALL');

  const loadData = useCallback(async () => {
    const db = await getMobileDb();
    const fRows = await db.getAllAsync<LocalFarmerRow>(
      `SELECT * FROM farmers ORDER BY updated_at DESC`
    );
    const gRows = await db.getAllAsync<{
      id: string;
      group_code: string;
      name: string;
      group_head_name: string;
      group_head_phone: string;
    }>(`SELECT id, group_code, name, group_head_name, group_head_phone FROM farmer_groups`);

    const map: Record<string, { code: string; name: string; headName: string; headPhone: string }> = {};
    for (const g of gRows) {
      map[g.id] = {
        code: g.group_code,
        name: g.name,
        headName: g.group_head_name,
        headPhone: g.group_head_phone,
      };
    }
    setFarmers(fRows);
    setGroupMap(map);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const filtered = useMemo(() => {
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return farmers.filter((f) => {
      if (statusFilter === 'ACTIVE' && f.status !== 'Active') return false;
      if (statusFilter === 'INACTIVE' && f.status === 'Active') return false;
      if (!tokens.length) return true;

      const grp = groupMap[f.farmer_group_id];
      const corpus = [
        f.full_name,
        f.registration_number,
        f.id,
        f.farmer_group_id,
        grp?.code || '',
        grp?.name || '',
        f.community,
        f.lga,
        f.phone,
      ]
        .join(' ')
        .toLowerCase();
      return tokens.every((t) => corpus.includes(t));
    });
  }, [farmers, groupMap, query, statusFilter]);

  const initiateCall = async (name: string, phone: string) => {
    const clean = phone.replace(/[^+\d]/g, '');
    const url = `tel:${clean}`;
    const canOpen = await Linking.canOpenURL(url);
    if (!canOpen) {
      Alert.alert('Dialer Unavailable', `Call ${name} at ${phone}`);
      return;
    }
    await Linking.openURL(url);
  };

  return (
    <View className="flex-1 bg-stone-100 p-3">
      {/* Full-Text Search Bar */}
      <View className="bg-white rounded-xl border border-stone-200 px-3 py-2 flex-row items-center gap-2 mb-2.5">
        <Search size={18} color="#78716c" />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search name, reg ID, group ID/code, community..."
          className="flex-1 text-sm text-stone-900"
        />
      </View>

      {/* Active vs Inactive Quick Filter + Enroll Button */}
      <View className="flex-row items-center justify-between mb-3 gap-2">
        <View className="flex-row gap-1.5">
          {(['ALL', 'ACTIVE', 'INACTIVE'] as StatusQuickFilter[]).map((opt) => (
            <Pressable
              key={opt}
              onPress={() => setStatusFilter(opt)}
              className={`px-3 py-1.5 rounded-lg border ${
                statusFilter === opt
                  ? 'bg-emerald-800 border-emerald-800'
                  : 'bg-white border-stone-200'
              }`}
            >
              <Text
                className={`text-xs font-bold ${
                  statusFilter === opt ? 'text-white' : 'text-stone-700'
                }`}
              >
                {opt === 'ALL' ? 'All' : opt === 'ACTIVE' ? 'Active' : 'Inactive'}
              </Text>
            </Pressable>
          ))}
        </View>

        <Pressable
          onPress={() => router.push('/farmer/register')}
          className="bg-emerald-700 px-3 py-1.5 rounded-lg flex-row items-center gap-1"
        >
          <Plus size={14} color="#ffffff" />
          <Text className="text-white text-xs font-bold">Enroll</Text>
        </Pressable>
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={
          <View className="bg-white rounded-xl p-8 items-center border border-stone-200">
            <Users size={28} color="#a8a29e" />
            <Text className="text-sm text-stone-500 mt-2">No matching farmers in local SQLite.</Text>
          </View>
        }
        renderItem={({ item }) => {
          const grp = groupMap[item.farmer_group_id];
          const crops: string[] = JSON.parse(item.crops_json || '[]');
          return (
            <View className="bg-white rounded-xl p-3.5 border border-stone-200 mb-2.5">
              <View className="flex-row items-center justify-between mb-1">
                <Text className="font-mono text-xs font-bold text-emerald-800">
                  {item.registration_number}
                </Text>
                <View className="flex-row items-center gap-1.5">
                  {item.sync_status !== 'synced' && (
                    <Text className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                      {item.sync_status === 'conflict' ? 'CONFLICT' : 'PENDING SYNC'}
                    </Text>
                  )}
                  <Text
                    className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                      item.status === 'Active'
                        ? 'bg-emerald-50 text-emerald-800'
                        : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    {item.status}
                  </Text>
                </View>
              </View>

              <Text className="text-base font-bold text-stone-900">{item.full_name}</Text>
              <Text className="text-xs text-stone-600 mt-0.5">
                {item.community} • {item.lga}
              </Text>
              <Text className="text-xs text-stone-600 mt-0.5">
                Group: {grp?.name || item.farmer_group_id} ({grp?.code || ''})
              </Text>
              <Text className="text-xs text-stone-700 mt-1 font-medium">
                Crops: {crops.join(', ')} • {item.farm_size_estimate_ha.toFixed(1)} Ha
              </Text>

              <View className="flex-row gap-2 mt-3 pt-2.5 border-t border-stone-100">
                <Pressable
                  onPress={() => initiateCall(item.full_name, item.phone)}
                  className="flex-1 bg-emerald-700 py-2 rounded-lg flex-row items-center justify-center gap-1.5"
                >
                  <Phone size={14} color="#ffffff" />
                  <Text className="text-white text-xs font-bold">Call Farmer</Text>
                </Pressable>

                {grp?.headPhone && (
                  <Pressable
                    onPress={() => initiateCall(grp.headName, grp.headPhone)}
                    className="flex-1 bg-stone-100 py-2 rounded-lg flex-row items-center justify-center gap-1.5"
                  >
                    <Phone size={14} color="#1b4332" />
                    <Text className="text-stone-800 text-xs font-bold">Call Group Head</Text>
                  </Pressable>
                )}
              </View>
            </View>
          );
        }}
      />
    </View>
  );
}
