import React from 'react';
import { View, Text, ScrollView, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import {
  GitCompare,
  Warehouse,
  Sprout,
  Award,
  ShieldCheck,
  ChevronRight,
} from 'lucide-react-native';
import { useAppStore } from '../../src/store/useAppStore';

export default function MobileMoreModulesScreen() {
  const router = useRouter();
  const { conflictCount, currentRole } = useAppStore();

  const modules = [
    {
      title: 'Supervisor Conflict Queue',
      subtitle: `${conflictCount} pending record conflict(s) to review`,
      icon: GitCompare,
      route: '/conflicts',
      highlight: conflictCount > 0,
    },
    {
      title: 'Warehouse & Input Ledger',
      subtitle: 'Verify depot stock balances & SIV receipts',
      icon: Warehouse,
      route: null,
      highlight: false,
    },
    {
      title: 'Crop Management & Seasons',
      subtitle: 'Planting cycles, varieties & expected yields',
      icon: Sprout,
      route: null,
      highlight: false,
    },
    {
      title: 'Agricultural Programmes',
      subtitle: 'Anchor Borrowers & Export Cocoa enrollment',
      icon: Award,
      route: null,
      highlight: false,
    },
  ];

  return (
    <ScrollView className="flex-1 bg-stone-100 p-4">
      <View className="bg-white rounded-2xl p-4 border border-stone-200 mb-4 flex-row items-center gap-3">
        <ShieldCheck size={22} color="#1b4332" />
        <View>
          <Text className="text-sm font-bold text-stone-900">Active Role: {currentRole}</Text>
          <Text className="text-xs text-stone-500">
            Clerk JWT verified & enforced server-side on sync
          </Text>
        </View>
      </View>

      <View className="gap-3">
        {modules.map((mod) => {
          const Icon = mod.icon;
          return (
            <Pressable
              key={mod.title}
              onPress={() => mod.route && router.push(mod.route as any)}
              className={`rounded-2xl p-4 border flex-row items-center justify-between ${
                mod.highlight
                  ? 'bg-amber-50 border-amber-300'
                  : 'bg-white border-stone-200'
              }`}
            >
              <View className="flex-row items-center gap-3 flex-1">
                <Icon size={22} color={mod.highlight ? '#b45309' : '#1b4332'} />
                <View className="flex-1">
                  <Text className="font-bold text-stone-900 text-sm">{mod.title}</Text>
                  <Text className="text-xs text-stone-600">{mod.subtitle}</Text>
                </View>
              </View>
              <ChevronRight size={18} color="#78716c" />
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}
