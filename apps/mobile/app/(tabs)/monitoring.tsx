import React, { useState, useCallback } from 'react';
import { View, Text, ScrollView, TextInput, Pressable, Alert, Image } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import * as Location from 'expo-location';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { Camera, MapPin, CheckCircle2 } from 'lucide-react-native';
import {
  getMobileDb,
  enqueueOfflineMutation,
  enqueueMediaUpload,
} from '../../src/db/sqlite';

const monitoringSchema = z.object({
  farmPlotId: z.string().min(1, 'Select a mapped farm plot'),
  cropStage: z.string().min(2, 'Enter crop growth stage'),
  pestSeverity: z.enum(['None', 'Low', 'Moderate', 'Severe']),
  weedPressure: z.enum(['Clean', 'Moderate', 'Heavy']),
  soilMoisture: z.enum(['Adequate', 'Dry', 'Waterlogged']),
  estimatedYieldBags: z.string().min(1, 'Estimated bags required'),
  issuesDetected: z.string().optional(),
  recommendations: z.string().optional(),
});

type MonitoringFormValues = z.infer<typeof monitoringSchema>;

interface PlotSummary {
  id: string;
  plot_code: string;
  farmer_id: string;
  location_name: string;
}

export default function MobileMonitoringScreen() {
  const [plots, setPlots] = useState<PlotSummary[]>([]);
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [gps, setGps] = useState<{ lat: number; lng: number; acc: number } | null>(null);

  const {
    control,
    handleSubmit,
    reset,
    setValue,
    formState: { errors },
  } = useForm<MonitoringFormValues>({
    resolver: zodResolver(monitoringSchema),
    defaultValues: {
      farmPlotId: '',
      cropStage: 'Flowering / Vegetative',
      pestSeverity: 'None',
      weedPressure: 'Clean',
      soilMoisture: 'Adequate',
      estimatedYieldBags: '25',
      issuesDetected: '',
      recommendations: '',
    },
  });

  useFocusEffect(
    useCallback(() => {
      async function loadPlots() {
        const db = await getMobileDb();
        const rows = await db.getAllAsync<PlotSummary>(
          `SELECT id, plot_code, farmer_id, location_name FROM farm_plots ORDER BY plot_code ASC`
        );
        setPlots(rows);
        if (rows.length > 0) {
          setValue('farmPlotId', rows[0].id);
        }
      }
      loadPlots();
    }, [setValue])
  );

  const capturePhoto = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Camera Permission Required', 'Grant camera permission to capture field evidence.');
      return;
    }
    const res = await ImagePicker.launchCameraAsync({ quality: 0.7 });
    if (!res.canceled && res.assets[0]) {
      const manipulated = await ImageManipulator.manipulateAsync(
        res.assets[0].uri,
        [{ resize: { width: 1280 } }],
        { compress: 0.75, format: ImageManipulator.SaveFormat.JPEG }
      );
      setPhotoUri(manipulated.uri);
    }
  };

  const lockGps = async () => {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Location Permission Required', 'Enable GPS to stamp inspection coordinates.');
      return;
    }
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    setGps({
      lat: Number(pos.coords.latitude.toFixed(6)),
      lng: Number(pos.coords.longitude.toFixed(6)),
      acc: Math.round(pos.coords.accuracy || 10),
    });
  };

  const onSubmit = async (values: MonitoringFormValues) => {
    const plot = plots.find((p) => p.id === values.farmPlotId);
    if (!plot) {
      Alert.alert('Select Plot', 'Choose a valid farm plot.');
      return;
    }

    const logId = `mon-${Date.now()}`;
    const logNumber = `FL-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const visitDate = new Date().toISOString().slice(0, 10);
    const lat = gps?.lat ?? 7.3775;
    const lng = gps?.lng ?? 3.947;

    const db = await getMobileDb();
    await db.runAsync(
      `INSERT INTO monitoring_logs
       (id, log_number, farm_plot_id, farmer_id, visit_date, crop_stage, pest_severity, weed_pressure, soil_moisture, estimated_yield_bags, issues_detected, recommendations, latitude, longitude, photo_local_uri, status, sync_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_sync')`,
      logId,
      logNumber,
      plot.id,
      plot.farmer_id,
      visitDate,
      values.cropStage,
      values.pestSeverity,
      values.weedPressure,
      values.soilMoisture,
      Number(values.estimatedYieldBags) || 0,
      values.issuesDetected || '',
      values.recommendations || '',
      lat,
      lng,
      photoUri,
      values.pestSeverity === 'Severe' ? 'Action Required' : 'Submitted'
    );

    if (photoUri) {
      await enqueueMediaUpload({
        id: `med-${logId}`,
        entity_type: 'monitoring_photo',
        entity_id: logId,
        local_uri: photoUri,
        content_type: 'image/jpeg',
      });
    }

    await enqueueOfflineMutation({
      mutation_id: `mut-mon-${logId}`,
      entity_type: 'monitoring_log',
      operation: 'CREATE',
      entity_id: logId,
      base_version: 0,
      payload_json: JSON.stringify({
        log_number: logNumber,
        farm_plot_id: plot.id,
        visit_date: visitDate,
        crop_stage: values.cropStage,
        pest_severity: values.pestSeverity,
        weed_pressure: values.weedPressure,
        soil_moisture: values.soilMoisture,
        estimated_yield_bags: Number(values.estimatedYieldBags) || 0,
        issues_detected: values.issuesDetected || '',
        recommendations: values.recommendations || '',
        latitude: lat,
        longitude: lng,
        gps_accuracy_meters: gps?.acc ?? null,
      }),
    });

    Alert.alert('Inspection Queued', `${logNumber} stored in SQLite and queued for sync.`);
    setPhotoUri(null);
    reset();
  };

  return (
    <ScrollView className="flex-1 bg-stone-100 p-4">
      <View className="bg-white rounded-2xl p-4 border border-stone-200 gap-3 mb-8">
        <Text className="text-base font-bold text-stone-900">Field Inspection Log</Text>

        {/* Plot Selector */}
        <Text className="text-xs font-semibold text-stone-600">Select Mapped Plot</Text>
        <Controller
          control={control}
          name="farmPlotId"
          render={({ field: { value, onChange } }) => (
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {plots.map((p) => (
                <Pressable
                  key={p.id}
                  onPress={() => onChange(p.id)}
                  className={`px-3 py-2 rounded-lg border mr-2 ${
                    value === p.id
                      ? 'bg-emerald-800 border-emerald-800'
                      : 'bg-stone-50 border-stone-200'
                  }`}
                >
                  <Text className={`text-xs font-bold ${value === p.id ? 'text-white' : 'text-stone-800'}`}>
                    {p.plot_code}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          )}
        />
        {errors.farmPlotId && (
          <Text className="text-xs text-red-600">{errors.farmPlotId.message}</Text>
        )}

        {/* Crop Stage */}
        <Text className="text-xs font-semibold text-stone-600">Crop Growth Stage</Text>
        <Controller
          control={control}
          name="cropStage"
          render={({ field: { value, onChange } }) => (
            <TextInput
              value={value}
              onChangeText={onChange}
              className="border border-stone-200 rounded-lg px-3 py-2 text-sm bg-stone-50"
            />
          )}
        />

        {/* Pest Severity */}
        <Text className="text-xs font-semibold text-stone-600">Pest Severity</Text>
        <Controller
          control={control}
          name="pestSeverity"
          render={({ field: { value, onChange } }) => (
            <View className="flex-row gap-2">
              {(['None', 'Low', 'Moderate', 'Severe'] as const).map((lvl) => (
                <Pressable
                  key={lvl}
                  onPress={() => onChange(lvl)}
                  className={`flex-1 py-2 rounded-lg border items-center ${
                    value === lvl ? 'bg-emerald-800 border-emerald-800' : 'bg-stone-50 border-stone-200'
                  }`}
                >
                  <Text className={`text-xs font-bold ${value === lvl ? 'text-white' : 'text-stone-700'}`}>
                    {lvl}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
        />

        {/* Yield Estimate */}
        <Text className="text-xs font-semibold text-stone-600">Estimated Yield (Bags)</Text>
        <Controller
          control={control}
          name="estimatedYieldBags"
          render={({ field: { value, onChange } }) => (
            <TextInput
              value={value}
              onChangeText={onChange}
              keyboardType="numeric"
              className="border border-stone-200 rounded-lg px-3 py-2 text-sm bg-stone-50 font-mono"
            />
          )}
        />

        {/* Notes */}
        <Text className="text-xs font-semibold text-stone-600">Issues & Agronomic Recommendations</Text>
        <Controller
          control={control}
          name="issuesDetected"
          render={({ field: { value, onChange } }) => (
            <TextInput
              value={value}
              onChangeText={onChange}
              placeholder="Describe canopy health, pests, or moisture stress..."
              multiline
              className="border border-stone-200 rounded-lg px-3 py-2 text-sm bg-stone-50 min-h-[72px]"
            />
          )}
        />

        {/* Camera & GPS Row */}
        <View className="flex-row gap-2 mt-1">
          <Pressable
            onPress={capturePhoto}
            className="flex-1 bg-stone-100 border border-stone-300 py-2.5 rounded-xl flex-row items-center justify-center gap-1.5"
          >
            <Camera size={16} color="#1b4332" />
            <Text className="text-xs font-bold text-stone-800">
              {photoUri ? 'Retake Photo' : 'Field Photo'}
            </Text>
          </Pressable>

          <Pressable
            onPress={lockGps}
            className="flex-1 bg-stone-100 border border-stone-300 py-2.5 rounded-xl flex-row items-center justify-center gap-1.5"
          >
            <MapPin size={16} color="#1b4332" />
            <Text className="text-xs font-bold text-stone-800">
              {gps ? `${gps.lat}, ${gps.lng}` : 'Stamp GPS'}
            </Text>
          </Pressable>
        </View>

        {photoUri && (
          <Image source={{ uri: photoUri }} className="w-full h-36 rounded-xl mt-2" resizeMode="cover" />
        )}

        <Pressable
          onPress={handleSubmit(onSubmit)}
          className="bg-emerald-800 py-3.5 rounded-xl flex-row items-center justify-center gap-2 mt-2"
        >
          <CheckCircle2 size={18} color="#ffffff" />
          <Text className="text-white font-bold text-sm">Save Inspection Offline</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}
