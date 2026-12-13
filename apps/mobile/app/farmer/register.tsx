import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, TextInput, Pressable, Alert, Image } from 'react-native';
import { useRouter } from 'expo-router';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { Camera, MapPin, CheckCircle2 } from 'lucide-react-native';
import {
  getMobileDb,
  enqueueOfflineMutation,
  enqueueMediaUpload,
} from '../../src/db/sqlite';

const registerFarmerSchema = z.object({
  fullName: z.string().min(2, 'Full name required'),
  phone: z.string().min(6, 'Valid Nigerian phone required'),
  community: z.string().min(2, 'Community required'),
  lga: z.string().min(2, 'LGA required'),
  farmerGroupId: z.string().min(1, 'Strictly 1 Farmer Group is required'),
  cropsText: z.string().min(2, 'Enter at least 1 crop'),
  farmSizeEstimateHa: z.string(),
});

type RegisterValues = z.infer<typeof registerFarmerSchema>;

interface HubRow {
  id: string;
  name: string;
  managed_lgas_json: string;
}

interface GroupRow {
  id: string;
  group_code: string;
  name: string;
  lga: string;
  hub_id: string;
}

export default function MobileFarmerRegisterScreen() {
  const router = useRouter();
  const [hubs, setHubs] = useState<HubRow[]>([]);
  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [gps, setGps] = useState<{ lat: number; lng: number; acc: number } | null>(null);

  const {
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<RegisterValues>({
    resolver: zodResolver(registerFarmerSchema),
    defaultValues: {
      fullName: '',
      phone: '+234 ',
      community: '',
      lga: 'Ondo Central (Idanre)',
      farmerGroupId: '',
      cropsText: 'Cocoa, Plantain Shade',
      farmSizeEstimateHa: '2.5',
    },
  });

  const selectedLga = watch('lga');

  useEffect(() => {
    async function loadOrgs() {
      const db = await getMobileDb();
      const hRows = await db.getAllAsync<HubRow>(`SELECT id, name, managed_lgas_json FROM agro_hubs`);
      const gRows = await db.getAllAsync<GroupRow>(
        `SELECT id, group_code, name, lga, hub_id FROM farmer_groups`
      );
      setHubs(hRows);
      setGroups(gRows);
      if (gRows.length > 0) {
        setValue('farmerGroupId', gRows[0].id);
      }
    }
    loadOrgs();
  }, [setValue]);

  const resolvedHub = hubs.find((h) => {
    const lgas: string[] = JSON.parse(h.managed_lgas_json || '[]');
    return lgas.some((l) => l.toLowerCase() === selectedLga.toLowerCase());
  });

  const captureKycPhoto = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Camera Permission', 'Camera access is needed for farmer KYC photo.');
      return;
    }
    const res = await ImagePicker.launchCameraAsync({ quality: 0.7 });
    if (!res.canceled && res.assets[0]) {
      setPhotoUri(res.assets[0].uri);
    }
  };

  const lockGps = async () => {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) return;
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    setGps({
      lat: Number(pos.coords.latitude.toFixed(6)),
      lng: Number(pos.coords.longitude.toFixed(6)),
      acc: Math.round(pos.coords.accuracy || 10),
    });
  };

  const onSubmit = async (values: RegisterValues) => {
    const hubId = resolvedHub?.id || groups.find((g) => g.id === values.farmerGroupId)?.hub_id || 'hub-sw-01';
    const crops = values.cropsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const farmerId = `frm-${Date.now()}`;
    const regNum = `GA-NG-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const now = new Date().toISOString();

    const db = await getMobileDb();
    await db.runAsync(
      `INSERT INTO farmers
       (id, registration_number, full_name, phone, community, lga, hub_id, farmer_group_id, crops_json, primary_crop, farm_size_estimate_ha, status, version, sync_status, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending Verification', 1, 'pending_sync', ?)`,
      farmerId,
      regNum,
      values.fullName.trim(),
      values.phone.trim(),
      values.community.trim(),
      values.lga.trim(),
      hubId,
      values.farmerGroupId,
      JSON.stringify(crops),
      crops[0] || 'Cocoa',
      Number(values.farmSizeEstimateHa) || 0,
      now
    );

    if (photoUri) {
      await enqueueMediaUpload({
        id: `med-${farmerId}`,
        entity_type: 'farmer_photo',
        entity_id: farmerId,
        local_uri: photoUri,
        content_type: 'image/jpeg',
      });
    }

    await enqueueOfflineMutation({
      mutation_id: `mut-frm-${farmerId}`,
      entity_type: 'farmer',
      operation: 'CREATE',
      entity_id: farmerId,
      base_version: 0,
      payload_json: JSON.stringify({
        registration_number: regNum,
        full_name: values.fullName.trim(),
        phone: values.phone.trim(),
        gender: 'Male',
        date_of_birth: '1985-01-01',
        community: values.community.trim(),
        lga: values.lga.trim(),
        farmer_group_id: values.farmerGroupId,
        crops,
        farm_size_estimate_ha: Number(values.farmSizeEstimateHa) || 0,
        status: 'Pending Verification',
        gps_latitude: gps?.lat ?? null,
        gps_longitude: gps?.lng ?? null,
        gps_accuracy_meters: gps?.acc ?? null,
      }),
    });

    Alert.alert('Farmer Saved Offline', `${values.fullName} (${regNum}) queued for sync.`);
    router.back();
  };

  return (
    <ScrollView className="flex-1 bg-stone-100 p-4">
      <View className="bg-white rounded-2xl p-4 border border-stone-200 gap-3 mb-8">
        <Text className="text-xs font-bold text-emerald-800 uppercase">
          LGA-Locked Hub: {resolvedHub?.name || 'Auto-assigned on sync'}
        </Text>

        <Text className="text-xs font-semibold text-stone-600">Full Name *</Text>
        <Controller
          control={control}
          name="fullName"
          render={({ field: { value, onChange } }) => (
            <TextInput
              value={value}
              onChangeText={onChange}
              placeholder="e.g. Babajide Ogunleye"
              className="border border-stone-200 rounded-lg px-3 py-2 text-sm bg-stone-50"
            />
          )}
        />
        {errors.fullName && <Text className="text-xs text-red-600">{errors.fullName.message}</Text>}

        <Text className="text-xs font-semibold text-stone-600">Phone Number *</Text>
        <Controller
          control={control}
          name="phone"
          render={({ field: { value, onChange } }) => (
            <TextInput
              value={value}
              onChangeText={onChange}
              keyboardType="phone-pad"
              className="border border-stone-200 rounded-lg px-3 py-2 text-sm bg-stone-50 font-mono"
            />
          )}
        />

        <Text className="text-xs font-semibold text-stone-600">Community & LGA *</Text>
        <Controller
          control={control}
          name="community"
          render={({ field: { value, onChange } }) => (
            <TextInput
              value={value}
              onChangeText={onChange}
              placeholder="Community"
              className="border border-stone-200 rounded-lg px-3 py-2 text-sm bg-stone-50"
            />
          )}
        />
        <Controller
          control={control}
          name="lga"
          render={({ field: { value, onChange } }) => (
            <TextInput
              value={value}
              onChangeText={onChange}
              placeholder="LGA"
              className="border border-stone-200 rounded-lg px-3 py-2 text-sm bg-stone-50"
            />
          )}
        />

        <Text className="text-xs font-semibold text-stone-600">Farmer Group (Strictly 1) *</Text>
        <Controller
          control={control}
          name="farmerGroupId"
          render={({ field: { value, onChange } }) => (
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {groups.map((g) => (
                <Pressable
                  key={g.id}
                  onPress={() => onChange(g.id)}
                  className={`px-3 py-2 rounded-lg border mr-2 ${
                    value === g.id
                      ? 'bg-emerald-800 border-emerald-800'
                      : 'bg-stone-50 border-stone-200'
                  }`}
                >
                  <Text className={`text-xs font-bold ${value === g.id ? 'text-white' : 'text-stone-800'}`}>
                    {g.group_code}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          )}
        />

        <Text className="text-xs font-semibold text-stone-600">Crops (comma separated) *</Text>
        <Controller
          control={control}
          name="cropsText"
          render={({ field: { value, onChange } }) => (
            <TextInput
              value={value}
              onChangeText={onChange}
              className="border border-stone-200 rounded-lg px-3 py-2 text-sm bg-stone-50"
            />
          )}
        />

        <View className="flex-row gap-2 mt-1">
          <Pressable
            onPress={captureKycPhoto}
            className="flex-1 bg-stone-100 border border-stone-300 py-2.5 rounded-xl flex-row items-center justify-center gap-1.5"
          >
            <Camera size={16} color="#1b4332" />
            <Text className="text-xs font-bold text-stone-800">KYC Photo</Text>
          </Pressable>
          <Pressable
            onPress={lockGps}
            className="flex-1 bg-stone-100 border border-stone-300 py-2.5 rounded-xl flex-row items-center justify-center gap-1.5"
          >
            <MapPin size={16} color="#1b4332" />
            <Text className="text-xs font-bold text-stone-800">
              {gps ? `${gps.lat}, ${gps.lng}` : 'Capture GPS'}
            </Text>
          </Pressable>
        </View>

        {photoUri && (
          <Image source={{ uri: photoUri }} className="w-full h-32 rounded-xl" resizeMode="cover" />
        )}

        <Pressable
          onPress={handleSubmit(onSubmit)}
          className="bg-emerald-800 py-3.5 rounded-xl flex-row items-center justify-center gap-2 mt-2"
        >
          <CheckCircle2 size={18} color="#ffffff" />
          <Text className="text-white font-bold text-sm">Save Farmer to Offline Registry</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}
