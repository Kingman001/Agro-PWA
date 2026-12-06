import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  X,
  MapPin,
  Navigation,
  Undo2,
  Trash2,
  Check,
  AlertCircle,
  Compass,
  Footprints,
} from 'lucide-react';
import { AgroHub, Farmer, FarmPlot, LatLng, PlotStatus } from '../../types';
import {
  calculatePolygonAreaHectares,
  calculatePolygonCentroid,
  calculatePolygonPerimeterMeters,
  getHubForLga,
} from '../../services/geoUtils';

interface FarmPlotMapperModalProps {
  farmers: Farmer[];
  hubs: AgroHub[];
  preselectedFarmerId?: string;
  currentUserId: string;
  onClose: () => void;
  onSavePlot: (plot: FarmPlot) => void;
}

const CROP_OPTIONS = [
  'Cocoa',
  'Yellow Maize',
  'Soybeans',
  'Cassava',
  'Plantain Shade',
  'Cowpea Intercrop',
  'Sesame',
  'Yam',
  'Rice',
];

const LGA_COORDINATE_SEEDS: Record<string, LatLng> = {
  'Ondo Central (Idanre)': { lat: 7.105, lng: 5.108 },
  'Oyo Oke-Ogun': { lat: 7.976, lng: 3.591 },
  'Benue South (Gboko)': { lat: 7.322, lng: 9.001 },
  'Benue North (Makurdi)': { lat: 7.732, lng: 8.539 },
  'Osun East (Ife)': { lat: 7.482, lng: 4.56 },
  'Abia North (Umunneochi)': { lat: 5.985, lng: 7.385 },
  'Abia Central (Ikwuano)': { lat: 5.472, lng: 7.568 },
  'Kaduna North (Zaria)': { lat: 11.085, lng: 7.719 },
  'Kaduna Central (Giwa)': { lat: 11.245, lng: 7.445 },
};

export const FarmPlotMapperModal: React.FC<FarmPlotMapperModalProps> = ({
  farmers,
  hubs,
  preselectedFarmerId,
  currentUserId,
  onClose,
  onSavePlot,
}) => {
  const initialFarmer =
    farmers.find((f) => f.id === preselectedFarmerId) || farmers[0];

  const [selectedFarmerId, setSelectedFarmerId] = useState<string>(
    initialFarmer?.id || ''
  );
  const [locationName, setLocationName] = useState('');
  const [selectedCrops, setSelectedCrops] = useState<string[]>(
    initialFarmer?.crops?.length ? [initialFarmer.crops[0]] : ['Cocoa']
  );
  const [soilType, setSoilType] = useState('Ferric Luvisol');
  const [irrigationType, setIrrigationType] = useState('Rain-fed');
  const [status, setStatus] = useState<PlotStatus>('Active');
  const [vertices, setVertices] = useState<LatLng[]>([]);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const mapRef = useRef<HTMLDivElement>(null);
  const leafletMapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.FeatureGroup | null>(null);

  const selectedFarmer = farmers.find((f) => f.id === selectedFarmerId);
  const resolvedHub = selectedFarmer
    ? getHubForLga(selectedFarmer.lga, hubs)
    : undefined;

  // Live GPS geodesic metrics
  const areaHectares = calculatePolygonAreaHectares(vertices);
  const perimeterMeters = calculatePolygonPerimeterMeters(vertices);
  const centroid = calculatePolygonCentroid(vertices);

  // Sync crops default when owner farmer changes
  const handleFarmerChange = (farmerId: string) => {
    setSelectedFarmerId(farmerId);
    const f = farmers.find((item) => item.id === farmerId);
    if (f && f.crops.length > 0) {
      setSelectedCrops([f.crops[0]]);
    }
    const seed = f ? LGA_COORDINATE_SEEDS[f.lga] : undefined;
    if (seed && leafletMapRef.current) {
      leafletMapRef.current.flyTo([seed.lat, seed.lng], 15, { duration: 0.8 });
    }
  };

  // Initialize Leaflet interactive vertex-capture map
  useEffect(() => {
    if (!mapRef.current || leafletMapRef.current) return;

    const initialSeed =
      (initialFarmer && LGA_COORDINATE_SEEDS[initialFarmer.lga]) || {
        lat: 7.3775,
        lng: 3.947,
      };

    const map = L.map(mapRef.current, {
      center: [initialSeed.lat, initialSeed.lng],
      zoom: 15,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const group = L.featureGroup().addTo(map);
    layerGroupRef.current = group;
    leafletMapRef.current = map;

    map.on('click', (e: L.LeafletMouseEvent) => {
      setVertices((prev) => [
        ...prev,
        {
          lat: Number(e.latlng.lat.toFixed(6)),
          lng: Number(e.latlng.lng.toFixed(6)),
        },
      ]);
    });

    return () => {
      map.remove();
      leafletMapRef.current = null;
    };
  }, []);

  // Redraw polygon and corner markers whenever vertices update
  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    vertices.forEach((v, idx) => {
      const marker = L.circleMarker([v.lat, v.lng], {
        radius: 6,
        color: '#065f46',
        fillColor: '#10b981',
        fillOpacity: 1,
        weight: 2,
      });
      marker.bindTooltip(`Corner ${idx + 1}`, { direction: 'top' });
      group.addLayer(marker);
    });

    if (vertices.length >= 2) {
      const latLngs = vertices.map((v) => [v.lat, v.lng] as [number, number]);
      if (vertices.length >= 3) {
        const polygon = L.polygon(latLngs, {
          color: '#047857',
          weight: 2.5,
          fillColor: '#10b981',
          fillOpacity: 0.25,
        });
        group.addLayer(polygon);
      } else {
        const line = L.polyline(latLngs, { color: '#047857', weight: 2, dashArray: '4 4' });
        group.addLayer(line);
      }
    }
  }, [vertices]);

  const handleCaptureGpsCorner = () => {
    if (!navigator.geolocation) {
      setGpsError('Browser Geolocation is unavailable. Click map pins or simulate perimeter walk.');
      return;
    }
    setGpsLoading(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const pt = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        setVertices((prev) => [...prev, pt]);
        leafletMapRef.current?.flyTo([pt.lat, pt.lng], 17);
        setGpsLoading(false);
      },
      (err) => {
        setGpsError(`GPS signal unavailable (${err.message}). Click on map or simulate perimeter walk.`);
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSimulateBoundaryWalk = () => {
    setGpsError(null);
    const seed =
      (selectedFarmer && LGA_COORDINATE_SEEDS[selectedFarmer.lga]) || {
        lat: 7.3775,
        lng: 3.947,
      };
    // Offset slightly per existing vertices or timestamp for realistic distinct farm plot
    const jitter = ((Date.now() % 100) - 50) * 0.00015;
    const baseLat = seed.lat + jitter;
    const baseLng = seed.lng + jitter;
    const simulated: LatLng[] = [
      { lat: Number((baseLat + 0.0009).toFixed(6)), lng: Number((baseLng - 0.0008).toFixed(6)) },
      { lat: Number((baseLat + 0.0011).toFixed(6)), lng: Number((baseLng + 0.0011).toFixed(6)) },
      { lat: Number((baseLat - 0.0008).toFixed(6)), lng: Number((baseLng + 0.0012).toFixed(6)) },
      { lat: Number((baseLat - 0.001).toFixed(6)), lng: Number((baseLng - 0.0007).toFixed(6)) },
    ];
    setVertices(simulated);
    leafletMapRef.current?.fitBounds(
      simulated.map((p) => [p.lat, p.lng] as [number, number]),
      { padding: [40, 40], maxZoom: 17 }
    );
  };

  const toggleCrop = (crop: string) => {
    setSelectedCrops((prev) =>
      prev.includes(crop) ? prev.filter((c) => c !== crop) : [...prev, crop]
    );
  };

  const handleSave = () => {
    setFormError(null);
    if (!selectedFarmer) {
      setFormError('Select the single owning farmer for this farm plot.');
      return;
    }
    if (!locationName.trim()) {
      setFormError('Enter a farm parcel location / site description.');
      return;
    }
    if (vertices.length < 3 || areaHectares <= 0) {
      setFormError('Capture at least 3 GPS boundary corners so the exact site and size (Ha) can be computed.');
      return;
    }
    if (selectedCrops.length === 0) {
      setFormError('Select at least one crop grown on this farm plot.');
      return;
    }

    const lgaPrefix = selectedFarmer.lga.slice(0, 2).toUpperCase();
    const code = `PLT-${lgaPrefix}-${Math.floor(100 + Math.random() * 900)}`;

    const newPlot: FarmPlot = {
      id: `plt-${Date.now()}`,
      plotCode: code,
      farmerId: selectedFarmer.id, // Strictly 1 single owner farmer
      farmerName: selectedFarmer.fullName,
      farmerPhone: selectedFarmer.phone,
      locationName: locationName.trim(),
      lga: selectedFarmer.lga,
      district: selectedFarmer.lga,
      hubId: resolvedHub?.id || selectedFarmer.hubId,
      hubName: resolvedHub?.name || selectedFarmer.hubName,
      latitude: centroid.lat,
      longitude: centroid.lng,
      areaHectares,
      perimeterMeters,
      gpsVerified: true,
      cropTypes: selectedCrops,
      soilType,
      irrigationType,
      status,
      boundaryPolygon: vertices,
      healthScore: 85,
      mappedBy: currentUserId,
      mappedAt: new Date().toISOString(),
    };

    onSavePlot(newPlot);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-6 overflow-y-auto">
      <div className="w-full max-w-4xl bg-white rounded-2xl shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="bg-emerald-900 text-white px-5 py-4 flex items-center justify-between border-b border-emerald-800">
          <div>
            <div className="flex items-center gap-2">
              <Compass className="w-5 h-5 text-emerald-300" />
              <h2 className="text-base sm:text-lg font-bold">GPS Farm Boundary & Size Mapper</h2>
            </div>
            <p className="text-xs text-emerald-100/90 mt-0.5">
              Walk perimeter or drop GPS vertices to compute exact site coordinates & size (Ha). One farm belongs strictly to one farmer.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-emerald-200 hover:text-white hover:bg-emerald-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 overflow-y-auto flex-1 grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
          {/* Left Form Controls */}
          <div className="lg:col-span-5 space-y-4">
            {formError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <div>
              <label className="block font-semibold text-stone-700 mb-1">
                Owning Farmer (Single Owner) *
              </label>
              <select
                value={selectedFarmerId}
                onChange={(e) => handleFarmerChange(e.target.value)}
                className="w-full px-3 py-2 border border-stone-200 rounded-lg focus:ring-1 focus:ring-emerald-600 focus:outline-none bg-white"
              >
                {farmers.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.fullName} ({f.registrationNumber}) — {f.lga}
                  </option>
                ))}
              </select>
              {selectedFarmer && (
                <p className="mt-1 text-[11px] text-emerald-800 font-medium">
                  Governing Hub: {resolvedHub?.name || selectedFarmer.hubName} ({selectedFarmer.lga})
                </p>
              )}
            </div>

            <div>
              <label className="block font-semibold text-stone-700 mb-1">
                Farm Site / Location Name *
              </label>
              <input
                type="text"
                value={locationName}
                onChange={(e) => setLocationName(e.target.value)}
                placeholder="e.g. Oke-Igbo Riverbed Parcel 3"
                className="w-full px-3 py-2 border border-stone-200 rounded-lg focus:ring-1 focus:ring-emerald-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-stone-700 mb-1.5">
                Crops Cultivated on This Plot *
              </label>
              <div className="flex flex-wrap gap-1.5">
                {CROP_OPTIONS.map((crop) => {
                  const active = selectedCrops.includes(crop);
                  return (
                    <button
                      key={crop}
                      type="button"
                      onClick={() => toggleCrop(crop)}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition ${
                        active
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                      }`}
                    >
                      {crop}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-stone-700 mb-1">Soil Type</label>
                <input
                  type="text"
                  value={soilType}
                  onChange={(e) => setSoilType(e.target.value)}
                  className="w-full px-3 py-1.5 border border-stone-200 rounded-lg focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-stone-700 mb-1">Irrigation</label>
                <select
                  value={irrigationType}
                  onChange={(e) => setIrrigationType(e.target.value)}
                  className="w-full px-3 py-1.5 border border-stone-200 rounded-lg bg-white focus:outline-none"
                >
                  <option value="Rain-fed">Rain-fed</option>
                  <option value="Drip & Rain-fed">Drip & Rain-fed</option>
                  <option value="Sprinkler Canal System">Sprinkler Canal System</option>
                  <option value="Rain-fed with Swale Catchment">Swale Catchment</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-stone-700 mb-1">Plot Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as PlotStatus)}
                className="w-full px-3 py-1.5 border border-stone-200 rounded-lg bg-white focus:outline-none"
              >
                <option value="Active">Active</option>
                <option value="Fallow">Fallow</option>
                <option value="Inspection Due">Inspection Due</option>
                <option value="Harvested">Harvested</option>
              </select>
            </div>

            {/* Live GPS Calculation Box */}
            <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2">
              <div className="flex items-center justify-between font-bold text-emerald-950">
                <span>Computed GPS Measurements</span>
                <span className="font-mono text-[11px]">{vertices.length} corners</span>
              </div>
              <div className="grid grid-cols-3 gap-2 font-mono">
                <div className="bg-white p-2 rounded-lg border border-emerald-200">
                  <span className="text-[10px] text-stone-500 block">EXACT SIZE</span>
                  <span className="font-bold text-emerald-800 text-sm">{areaHectares} Ha</span>
                </div>
                <div className="bg-white p-2 rounded-lg border border-emerald-200">
                  <span className="text-[10px] text-stone-500 block">PERIMETER</span>
                  <span className="font-bold text-stone-900 text-sm">{perimeterMeters} m</span>
                </div>
                <div className="bg-white p-2 rounded-lg border border-emerald-200">
                  <span className="text-[10px] text-stone-500 block">CENTROID</span>
                  <span className="font-bold text-stone-900 text-[11px]">
                    {vertices.length > 0 ? `${centroid.lat.toFixed(3)}, ${centroid.lng.toFixed(3)}` : '—'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Right Interactive GPS Polygon Map */}
          <div className="lg:col-span-7 flex flex-col space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCaptureGpsCorner}
                  disabled={gpsLoading}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold"
                >
                  <Navigation className={`w-3.5 h-3.5 ${gpsLoading ? 'animate-spin' : ''}`} />
                  <span>{gpsLoading ? 'Reading GPS...' : 'Drop Live GPS Corner'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleSimulateBoundaryWalk}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 font-semibold"
                >
                  <Footprints className="w-3.5 h-3.5" />
                  <span>Simulate 4-Corner Walk</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setVertices((prev) => prev.slice(0, -1))}
                  disabled={vertices.length === 0}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 disabled:opacity-40 text-stone-700 font-semibold"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>Undo</span>
                </button>
                <button
                  type="button"
                  onClick={() => setVertices([])}
                  disabled={vertices.length === 0}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white hover:bg-red-50 disabled:opacity-40 text-red-700 font-semibold"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              </div>
            </div>

            {gpsError && <p className="text-[11px] text-amber-700 italic">{gpsError}</p>}

            <div className="relative flex-1 min-h-[340px] rounded-xl border border-stone-200 overflow-hidden bg-stone-100">
              <div ref={mapRef} className="w-full h-full min-h-[340px] z-0" />
              <div className="absolute top-3 right-3 z-10 bg-white/95 backdrop-blur-xs px-3 py-1.5 rounded-lg border border-stone-200 shadow-xs text-[11px] text-stone-700 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-emerald-700" />
                <span>Click map corners or capture live GPS</span>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="bg-stone-50 border-t border-stone-200 px-5 py-3.5 flex items-center justify-between">
          <span className="text-[11px] text-stone-500">
            Area and centroid are automatically computed from GPS polygon coordinates.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-stone-200 bg-white text-stone-700 hover:bg-stone-100 font-semibold text-xs"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs shadow-xs"
            >
              <Check className="w-4 h-4" />
              <span>Save GPS Farm Plot</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
