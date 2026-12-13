import React, { useState, useCallback } from 'react';
import { View, Text, ScrollView, Pressable, TextInput, Alert } from 'react-native';
import { useFocusEffect } from 'expo-router';
import * as Location from 'expo-location';
import MapLibreGL from '@maplibre/maplibre-react-native';
import { MapPin, Navigation, Plus, Trash2, CheckCircle2 } from 'lucide-react-native';
import { getMobileDb, enqueueOfflineMutation, LocalFarmerRow } from '../../src/db/sqlite';
import {
  calculateCentroid,
  calculatePolygonAreaHectares,
  calculatePolygonPerimeterMeters,
  LatLng,
} from '../../src/utils/geo';

MapLibreGL.setAccessToken(null);

export default function MobileFarmMapsScreen() {
  const [farmers, setFarmers] = useState<LocalFarmerRow[]>([]);
  const [selectedFarmerId, setSelectedFarmerId] = useState<string>('');
  const [plotCode, setPlotCode] = useState(`PLT-NG-${Math.floor(1000 + Math.random() * 9000)}`);
  const [locationName, setLocationName] = useState('');
  const [cropInput, setCropInput] = useState('Cocoa');
  const [corners, setCorners] = useState<LatLng[]>([]);
  const [capturingGps, setCapturingGps] = useState(false);

  useFocusEffect(
    useCallback(() => {
      async function load() {
        const db = await getMobileDb();
        const rows = await db.getAllAsync<LocalFarmerRow>(`SELECT * FROM farmers ORDER BY full_name ASC`);
        setFarmers(rows);
        if (rows.length > 0 && !selectedFarmerId) {
          setSelectedFarmerId(rows[0].id);
        }
      }
      load();
    }, [selectedFarmerId])
  );

  const areaHa = calculatePolygonAreaHectares(corners);
  const perimeterM = calculatePolygonPerimeterMeters(corners);
  const centroid = calculateCentroid(corners);

  const handleCaptureCorner = async () => {
    setCapturingGps(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Required', 'Location permission is required to map farm boundaries.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Highest,
      });
      setCorners((prev) => [
        ...prev,
        {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        },
      ]);
    } catch (err: any) {
      Alert.alert('GPS Error', err?.message || 'Unable to lock GPS coordinates.');
    } finally {
      setCapturingGps(false);
    }
  };

  const handleSavePlot = async () => {
    if (!selectedFarmerId) {
      Alert.alert('Owner Required', 'Select the single owner farmer for this farm plot.');
      return;
    }
    if (!locationName.trim()) {
      Alert.alert('Location Required', 'Enter a descriptive plot location name.');
      return;
    }
    if (corners.length < 3) {
      Alert.alert('Boundary Required', 'Capture at least 3 GPS boundary corners.');
      return;
    }

    const owner = farmers.find((f) => f.id === selectedFarmerId);
    if (!owner) return;

    const plotId = `plt-${Date.now()}`;
    const now = new Date().toISOString();
    const cropTypes = cropInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const db = await getMobileDb();
    await db.runAsync(
      `INSERT INTO farm_plots
       (id, plot_code, farmer_id, location_name, lga, hub_id, latitude, longitude, area_hectares, perimeter_meters, crop_types_json, boundary_polygon_json, status, version, sync_status, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', 1, 'pending_sync', ?)`,
      plotId,
      plotCode.trim(),
      owner.id,
      locationName.trim(),
      owner.lga,
      owner.hub_id,
      centroid.lat,
      centroid.lng,
      areaHa,
      perimeterM,
      JSON.stringify(cropTypes.length ? cropTypes : ['Cocoa']),
      JSON.stringify(corners),
      now
    );

    await enqueueOfflineMutation({
      mutation_id: `mut-plot-${plotId}`,
      entity_type: 'farm_plot',
      operation: 'CREATE',
      entity_id: plotId,
      base_version: 0,
      payload_json: JSON.stringify({
        plot_code: plotCode.trim(),
        farmer_id: owner.id,
        location_name: locationName.trim(),
        lga: owner.lga,
        crop_types: cropTypes.length ? cropTypes : ['Cocoa'],
        boundary_polygon: corners,
        gps_verified: true,
      }),
    });

    Alert.alert(
      'Plot Saved Offline',
      `${plotCode} (${areaHa} Ha, ${perimeterM}m) saved to SQLite and queued for sync.`
    );
    setCorners([]);
    setLocationName('');
    setPlotCode(`PLT-NG-${Math.floor(1000 + Math.random() * 9000)}`);
  };

  const geoJsonFeature =
    corners.length >= 3
      ? {
          type: 'FeatureCollection' as const,
          features: [
            {
              type: 'Feature' as const,
              geometry: {
                type: 'Polygon' as const,
                coordinates: [
                  [...corners, corners[0]].map((c) => [c.lng, c.lat]),
                ],
              },
              properties: {},
            },
          ],
        }
      : null;

  return (
    <ScrollView className="flex-1 bg-stone-100 p-3">
      {/* MapLibre Interactive Map */}
      <View className="h-64 rounded-2xl overflow-hidden border border-stone-300 bg-stone-200 mb-3">
        <MapLibreGL.MapView
          style={{ flex: 1 }}
          mapStyle={process.env.EXPO_PUBLIC_MAPLIBRE_STYLE_URL || 'https://demotiles.maplibre.org/style.json'}
        >
          <MapLibreGL.Camera
            zoomLevel={corners.length > 0 ? 15 : 6}
            centerCoordinate={[centroid.lng, centroid.lat]}
          />
          {geoJsonFeature && (
            <MapLibreGL.ShapeSource id="active-polygon" shape={geoJsonFeature}>
              <MapLibreGL.FillLayer
                id="polygon-fill"
                style={{ fillColor: '#047857', fillOpacity: 0.35 }}
              />
              <MapLibreGL.LineLayer
                id="polygon-line"
                style={{ lineColor: '#1b4332', lineWidth: 2 }}
              />
            </MapLibreGL.ShapeSource>
          )}
        </MapLibreGL.MapView>
      </View>

      {/* Live Geodesic Area & Perimeter */}
      <View className="bg-white rounded-2xl p-4 border border-stone-200 mb-3 flex-row justify-between">
        <View>
          <Text className="text-[11px] font-bold text-stone-500">CORNERS</Text>
          <Text className="text-lg font-bold text-stone-900">{corners.length}</Text>
        </View>
        <View>
          <Text className="text-[11px] font-bold text-stone-500">EXACT AREA</Text>
          <Text className="text-lg font-bold text-emerald-800">{areaHa} Ha</Text>
        </View>
        <View>
          <Text className="text-[11px] font-bold text-stone-500">PERIMETER</Text>
          <Text className="text-lg font-bold text-stone-900">{perimeterM} m</Text>
        </View>
      </View>

      {/* GPS Capture Controls */}
      <View className="flex-row gap-2 mb-3">
        <Pressable
          onPress={handleCaptureCorner}
          disabled={capturingGps}
          className="flex-1 bg-emerald-800 py-3 rounded-xl flex-row items-center justify-center gap-2"
        >
          <Navigation size={16} color="#ffffff" />
          <Text className="text-white font-bold text-xs">
            {capturingGps ? 'Locking GPS...' : 'Capture Corner Point'}
          </Text>
        </Pressable>

        <Pressable
          onPress={() => setCorners([])}
          className="bg-white border border-stone-300 px-4 py-3 rounded-xl flex-row items-center justify-center gap-1"
        >
          <Trash2 size={16} color="#b91c1c" />
          <Text className="text-red-700 font-bold text-xs">Clear</Text>
        </Pressable>
      </View>

      {/* Single-Owner Assignment & Metadata */}
      <View className="bg-white rounded-2xl p-4 border border-stone-200 gap-3 mb-8">
        <Text className="font-bold text-stone-900 text-sm">Plot Metadata (Strictly 1 Owner Farmer)</Text>

        <View>
          <Text className="text-xs font-semibold text-stone-600 mb-1">Owner Farmer</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} className="flex-row gap-2">
            {farmers.map((f) => (
              <Pressable
                key={f.id}
                onPress={() => setSelectedFarmerId(f.id)}
                className={`px-3 py-1.5 rounded-lg border mr-2 ${
                  selectedFarmerId === f.id
                    ? 'bg-emerald-800 border-emerald-800'
                    : 'bg-stone-50 border-stone-200'
                }`}
              >
                <Text
                  className={`text-xs font-semibold ${
                    selectedFarmerId === f.id ? 'text-white' : 'text-stone-800'
                  }`}
                >
                  {f.full_name}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        <View>
          <Text className="text-xs font-semibold text-stone-600 mb-1">Plot Code</Text>
          <TextInput
            value={plotCode}
            onChangeText={setPlotCode}
            className="border border-stone-200 rounded-lg px-3 py-2 text-sm font-mono bg-stone-50"
          />
        </View>

        <View>
          <Text className="text-xs font-semibold text-stone-600 mb-1">Farm Site Location</Text>
          <TextInput
            value={locationName}
            onChangeText={setLocationName}
            placeholder="e.g. Idanre Hills Ridge Plot B"
            className="border border-stone-200 rounded-lg px-3 py-2 text-sm bg-stone-50"
          />
        </View>

        <View>
          <Text className="text-xs font-semibold text-stone-600 mb-1">Crops (comma separated)</Text>
          <TextInput
            value={cropInput}
            onChangeText={setCropInput}
            className="border border-stone-200 rounded-lg px-3 py-2 text-sm bg-stone-50"
          />
        </View>

        <Pressable
          onPress={handleSavePlot}
          className="bg-emerald-700 py-3 rounded-xl flex-row items-center justify-center gap-2 mt-1"
        >
          <CheckCircle2 size={18} color="#ffffff" />
          <Text className="text-white font-bold text-sm">Save Farm Polygon Offline</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}
