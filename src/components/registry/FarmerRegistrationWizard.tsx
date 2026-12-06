import React, { useMemo, useState } from 'react';
import {
  X,
  Camera,
  MapPin,
  Check,
  ArrowRight,
  ArrowLeft,
  Save,
  Send,
  AlertCircle,
  Sparkles,
  Building2,
  Users,
} from 'lucide-react';
import { AgroHub, Farmer, FarmerGroup, UserRole } from '../../types';
import { useGeolocation } from '../../hooks/useGeolocation';
import { offlineStorage } from '../../services/offlineStorage';
import { getHubForLga } from '../../services/geoUtils';
import { INITIAL_AGRO_HUBS, INITIAL_FARMER_GROUPS } from '../../services/sampleData';

interface WizardProps {
  onClose: () => void;
  onSaveFarmer: (farmer: Farmer, isDraft: boolean) => void;
  activeRole: UserRole;
  currentUserId: string;
  currentUserName: string;
  agroHubs?: AgroHub[];
  farmerGroups?: FarmerGroup[];
}

const AVAILABLE_CROPS = [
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

export const FarmerRegistrationWizard: React.FC<WizardProps> = ({
  onClose,
  onSaveFarmer,
  activeRole,
  currentUserId,
  currentUserName,
  agroHubs = INITIAL_AGRO_HUBS,
  farmerGroups = INITIAL_FARMER_GROUPS,
}) => {
  const [currentStep, setCurrentStep] = useState<number>(1);
  const geo = useGeolocation();

  // All LGAs managed by Glean Agro Hubs
  const allManagedLgas = useMemo(
    () => agroHubs.flatMap((h) => h.managedLgas),
    [agroHubs]
  );

  const defaultLga = allManagedLgas[0] || 'Ondo Central (Idanre)';

  // Form State
  const [fullName, setFullName] = useState('');
  const [nationalId, setNationalId] = useState('');
  const [phone, setPhone] = useState('');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Other'>('Male');
  const [dob, setDob] = useState('1985-05-15');
  const [lga, setLga] = useState(defaultLga);
  const [community, setCommunity] = useState('');

  // Strictly 1 Farmer Group filtered by LGA/Hub
  const eligibleGroups = useMemo(() => {
    const byLga = farmerGroups.filter((g) => g.lga === lga);
    if (byLga.length > 0) return byLga;
    const hub = getHubForLga(lga, agroHubs);
    return hub ? farmerGroups.filter((g) => g.hubId === hub.id) : farmerGroups;
  }, [lga, farmerGroups, agroHubs]);

  const [farmerGroupId, setFarmerGroupId] = useState<string>(
    eligibleGroups[0]?.id || farmerGroups[0]?.id || ''
  );

  // Multiple crops supported per farmer
  const [selectedCrops, setSelectedCrops] = useState<string[]>(['Cocoa']);
  const [farmSize, setFarmSize] = useState<number>(3.5);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Automatically resolve the ONLY Glean Agro Hub responsible for the chosen LGA
  const assignedHub = useMemo(() => getHubForLga(lga, agroHubs), [lga, agroHubs]);
  const selectedGroup = useMemo(
    () =>
      eligibleGroups.find((g) => g.id === farmerGroupId) ||
      eligibleGroups[0] ||
      farmerGroups[0],
    [eligibleGroups, farmerGroupId, farmerGroups]
  );

  const handleLgaChange = (newLga: string) => {
    setLga(newLga);
    const matchingByLga = farmerGroups.filter((g) => g.lga === newLga);
    if (matchingByLga.length > 0) {
      setFarmerGroupId(matchingByLga[0].id);
    } else {
      const hub = getHubForLga(newLga, agroHubs);
      const byHub = hub ? farmerGroups.filter((g) => g.hubId === hub.id) : [];
      if (byHub.length > 0) {
        setFarmerGroupId(byHub[0].id);
      }
    }
  };

  const toggleCrop = (crop: string) => {
    setSelectedCrops((prev) =>
      prev.includes(crop) ? prev.filter((c) => c !== crop) : [...prev, crop]
    );
  };

  // Photo capture handler
  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setPhotoPreview(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleNext = () => {
    setValidationError(null);
    if (currentStep === 1) {
      if (!fullName.trim()) {
        setValidationError('Full farmer name is required.');
        return;
      }
      if (!phone.trim()) {
        setValidationError('Valid contact phone number is required.');
        return;
      }
      if (!nationalId.trim()) {
        setValidationError('National identification number (KYC) is required.');
        return;
      }
    } else if (currentStep === 2) {
      if (!community.trim()) {
        setValidationError('Community / Village name is required.');
        return;
      }
      if (!assignedHub) {
        setValidationError('Selected LGA must map to a valid Glean Agro Hub.');
        return;
      }
      if (!selectedGroup) {
        setValidationError('A farmer must belong to exactly 1 Farmer Group.');
        return;
      }
      if (selectedCrops.length === 0) {
        setValidationError('Select at least one crop enterprise.');
        return;
      }
    }
    setCurrentStep((prev) => Math.min(prev + 1, 4));
  };

  const handleBack = () => {
    setValidationError(null);
    setCurrentStep((prev) => Math.max(prev - 1, 1));
  };

  const handleComplete = async (isDraft: boolean) => {
    if (!assignedHub || !selectedGroup) return;
    const regNumber = `GA-NG-2026-${Math.floor(1000 + Math.random() * 9000)}`;
    const newFarmer: Farmer = {
      id: `frm-${Date.now()}`,
      registrationNumber: regNumber,
      fullName: fullName.trim(),
      nationalId: nationalId.trim(),
      phone: phone.trim(),
      gender,
      dateOfBirth: dob,
      lga,
      district: lga,
      community: community.trim(),
      hubId: assignedHub.id,
      hubName: assignedHub.name,
      farmerGroupId: selectedGroup.id,
      farmerGroupName: selectedGroup.name,
      groupHeadName: selectedGroup.groupHeadName,
      groupHeadPhone: selectedGroup.groupHeadPhone,
      cooperative: selectedGroup.cooperative || selectedGroup.name,
      crops: selectedCrops,
      primaryCrop: selectedCrops[0] || 'Cocoa',
      farmSizeEstimateHa: Number(farmSize) || 1,
      status: isDraft ? 'Pending Verification' : 'Active',
      photoUrl: photoPreview || undefined,
      registeredBy: currentUserId,
      registeredByName: currentUserName,
      registeredAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      syncStatus: isDraft ? 'local_draft' : 'synced',
      gpsCoordinates:
        geo.latitude && geo.longitude
          ? {
              latitude: geo.latitude,
              longitude: geo.longitude,
              accuracyMeters: geo.accuracy || 5,
            }
          : undefined,
    };

    if (isDraft) {
      await offlineStorage.saveDraft({
        id: newFarmer.id,
        type: 'farmer',
        data: newFarmer,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }

    onSaveFarmer(newFarmer, isDraft);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-6 overflow-y-auto">
      <div className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="bg-emerald-900 text-white px-5 py-4 flex items-center justify-between border-b border-emerald-800">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs px-2 py-0.5 rounded bg-emerald-800 text-emerald-200 uppercase tracking-wider font-semibold font-mono">
                Field Wizard
              </span>
              <h2 className="text-base sm:text-lg font-bold">Farmer Registration</h2>
            </div>
            <p className="text-xs text-emerald-100/90 mt-0.5">
              Touch-optimized enrollment with LGA Hub binding, Farmer Group & multi-crop support
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-emerald-300 hover:text-white hover:bg-emerald-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Step Progress Indicators */}
        <div className="bg-stone-50 border-b border-stone-200 px-6 py-3">
          <div className="flex items-center justify-between max-w-md mx-auto">
            {[
              { num: 1, label: 'Identity & Bio' },
              { num: 2, label: 'LGA, Hub & Group' },
              { num: 3, label: 'GPS Geofence' },
              { num: 4, label: 'Review & Save' },
            ].map((s) => (
              <div key={s.num} className="flex items-center gap-2">
                <div
                  className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                    currentStep === s.num
                      ? 'bg-emerald-700 text-white ring-4 ring-emerald-100'
                      : currentStep > s.num
                      ? 'bg-emerald-700 text-white'
                      : 'bg-stone-200 text-stone-600'
                  }`}
                >
                  {currentStep > s.num ? <Check className="w-4 h-4" /> : s.num}
                </div>
                <span
                  className={`hidden sm:inline text-xs font-medium ${
                    currentStep === s.num ? 'text-stone-900 font-bold' : 'text-stone-500'
                  }`}
                >
                  {s.label}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Wizard Step Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-4 text-xs">
          {validationError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 flex items-center gap-2 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{validationError}</span>
            </div>
          )}

          {/* STEP 1: Personal & Bio Data */}
          {currentStep === 1 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-stone-700 font-semibold mb-1">
                    Full Legal Name *
                  </label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Babajide Ogunleye"
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg focus:ring-1 focus:ring-emerald-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-stone-700 font-semibold mb-1">
                    National ID Number (NIN / Voter's Card) *
                  </label>
                  <input
                    type="text"
                    value={nationalId}
                    onChange={(e) => setNationalId(e.target.value)}
                    placeholder="e.g. NIN-71829304192"
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg focus:ring-1 focus:ring-emerald-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-stone-700 font-semibold mb-1">
                    Primary Phone Number *
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+234 803 000 0000"
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg focus:ring-1 focus:ring-emerald-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-stone-700 font-semibold mb-1">Gender *</label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value as any)}
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg focus:ring-1 focus:ring-emerald-600 focus:outline-none"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="block text-stone-700 font-semibold mb-1">Date of Birth</label>
                  <input
                    type="date"
                    value={dob}
                    onChange={(e) => setDob(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg focus:ring-1 focus:ring-emerald-600 focus:outline-none"
                  />
                </div>
              </div>

              {/* Photo Capture */}
              <div className="pt-2 border-t border-stone-200">
                <label className="block text-stone-700 font-semibold mb-1.5">
                  Farmer Facial Photo / Camera Capture
                </label>
                <div className="flex items-center gap-4">
                  <div className="w-20 h-20 rounded-xl bg-stone-100 border border-stone-200 overflow-hidden flex items-center justify-center shrink-0">
                    {photoPreview ? (
                      <img
                        src={photoPreview}
                        alt="Captured farmer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Camera className="w-6 h-6 text-stone-400" />
                    )}
                  </div>

                  <div className="space-y-1">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold cursor-pointer">
                      <Camera className="w-3.5 h-3.5" />
                      <span>Take Photo / Upload</span>
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={handlePhotoUpload}
                        className="hidden"
                      />
                    </label>
                    <p className="text-[11px] text-stone-500">
                      Supports direct mobile rear camera capture for biometric identity records.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: LGA -> Hub, Farmer Group (Single), and Multiple Crops */}
          {currentStep === 2 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-stone-700 font-semibold mb-1">
                    Local Government Area (LGA) *
                  </label>
                  <select
                    value={lga}
                    onChange={(e) => handleLgaChange(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg focus:ring-1 focus:ring-emerald-600 focus:outline-none"
                  >
                    {allManagedLgas.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-stone-700 font-semibold mb-1">
                    Community / Village *
                  </label>
                  <input
                    type="text"
                    value={community}
                    onChange={(e) => setCommunity(e.target.value)}
                    placeholder="e.g. Idanre Hills"
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg focus:ring-1 focus:ring-emerald-600 focus:outline-none"
                  />
                </div>
              </div>

              {/* Governing Glean Agro Hub (Locked to LGA) */}
              {assignedHub && (
                <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-xl flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <Building2 className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
                    <div>
                      <div className="font-bold text-emerald-950">
                        Governing Hub: {assignedHub.name} ({assignedHub.hubCode})
                      </div>
                      <div className="text-[11px] text-emerald-800">
                        Auto-assigned for <strong>{lga}</strong> • Coordinator: {assignedHub.managerName} ({assignedHub.managerPhone})
                      </div>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 font-semibold text-[10px] shrink-0">
                    LGA Locked
                  </span>
                </div>
              )}

              {/* Farmer Group (Strictly 1 Group per Farmer, routed via Group Head) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-stone-700 font-semibold mb-1">
                    Farmer Group (1 Group Only) *
                  </label>
                  <select
                    value={selectedGroup?.id || ''}
                    onChange={(e) => setFarmerGroupId(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg focus:ring-1 focus:ring-emerald-600 focus:outline-none"
                  >
                    {eligibleGroups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({g.groupCode})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-stone-700 font-semibold mb-1">
                    Estimated Total Land Area (Hectares)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={farmSize}
                    onChange={(e) => setFarmSize(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg focus:ring-1 focus:ring-emerald-600 focus:outline-none"
                  />
                </div>
              </div>

              {selectedGroup && (
                <div className="p-3 bg-stone-50 border border-stone-200 rounded-xl flex items-center justify-between text-[11px]">
                  <div className="flex items-center gap-2 text-stone-700">
                    <Users className="w-4 h-4 text-stone-500" />
                    <span>
                      Group Head: <strong className="text-stone-900">{selectedGroup.groupHeadName}</strong> • {selectedGroup.groupHeadPhone}
                    </span>
                  </div>
                  <span className="text-stone-500">Group engagements route via Head</span>
                </div>
              )}

              {/* Multiple Crops Selection */}
              <div>
                <label className="block text-stone-700 font-semibold mb-1.5">
                  Cultivated Crops (Select Multiple based on Farm Parcels) *
                </label>
                <div className="flex flex-wrap gap-2">
                  {AVAILABLE_CROPS.map((crop) => {
                    const isSelected = selectedCrops.includes(crop);
                    return (
                      <button
                        key={crop}
                        type="button"
                        onClick={() => toggleCrop(crop)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition ${
                          isSelected
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
                        }`}
                      >
                        {isSelected ? `✓ ${crop}` : crop}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: GPS Geofence & Location Capture */}
          {currentStep === 3 && (
            <div className="space-y-4">
              <div className="p-4 bg-emerald-50/60 border border-emerald-200 rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-emerald-950 font-bold">
                    <MapPin className="w-4 h-4 text-emerald-700" />
                    <span>Field GPS Stamp</span>
                  </div>
                  {geo.accuracy && (
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 font-mono">
                      Accuracy: &plusmn;{geo.accuracy}m
                    </span>
                  )}
                </div>

                <p className="text-[11px] text-stone-600">
                  Acquire accurate GPS satellite coordinates directly on the farmer's homestead or main plot gate for anti-fraud traceability.
                </p>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={geo.captureGPS}
                    disabled={geo.loading}
                    className="flex items-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white rounded-lg font-semibold"
                  >
                    <MapPin className={`w-4 h-4 ${geo.loading ? 'animate-bounce' : ''}`} />
                    <span>{geo.loading ? 'Acquiring GPS Fix...' : 'Capture Current Location'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => geo.setManualCoordinates(7.976, 3.591, 4.0)}
                    className="text-[11px] text-emerald-800 hover:underline"
                  >
                    (Simulate Field Fix)
                  </button>
                </div>

                {geo.latitude && geo.longitude && (
                  <div className="p-3 bg-white rounded-lg border border-emerald-200 grid grid-cols-2 gap-2 text-xs font-mono">
                    <div>
                      <span className="text-stone-500 block text-[10px]">LATITUDE</span>
                      <span className="font-bold text-stone-900">{geo.latitude}</span>
                    </div>
                    <div>
                      <span className="text-stone-500 block text-[10px]">LONGITUDE</span>
                      <span className="font-bold text-stone-900">{geo.longitude}</span>
                    </div>
                  </div>
                )}

                {geo.error && (
                  <p className="text-[11px] text-amber-700 italic">{geo.error}</p>
                )}
              </div>
            </div>
          )}

          {/* STEP 4: Review & Submit */}
          {currentStep === 4 && (
            <div className="space-y-4">
              <div className="p-4 bg-stone-50 rounded-xl border border-stone-200 space-y-3">
                <h3 className="font-bold text-stone-900 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-emerald-700" />
                  <span>Dossier Verification Summary</span>
                </h3>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-stone-500 block text-[11px]">Farmer Name</span>
                    <span className="font-bold text-stone-900">{fullName}</span>
                  </div>
                  <div>
                    <span className="text-stone-500 block text-[11px]">National ID</span>
                    <span className="font-bold text-stone-900">{nationalId}</span>
                  </div>
                  <div>
                    <span className="text-stone-500 block text-[11px]">Phone Contact</span>
                    <span className="font-bold text-stone-900">{phone}</span>
                  </div>
                  <div>
                    <span className="text-stone-500 block text-[11px]">LGA & Community</span>
                    <span className="font-bold text-stone-900">
                      {community}, {lga}
                    </span>
                  </div>
                  <div>
                    <span className="text-stone-500 block text-[11px]">Glean Agro Hub</span>
                    <span className="font-bold text-emerald-800">{assignedHub?.name}</span>
                  </div>
                  <div>
                    <span className="text-stone-500 block text-[11px]">Farmer Group (Head)</span>
                    <span className="font-bold text-stone-900">
                      {selectedGroup?.name} ({selectedGroup?.groupHeadName})
                    </span>
                  </div>
                  <div>
                    <span className="text-stone-500 block text-[11px]">Crops & Est. Size</span>
                    <span className="font-bold text-stone-900">
                      {selectedCrops.join(', ')} • {farmSize} Ha
                    </span>
                  </div>
                  <div>
                    <span className="text-stone-500 block text-[11px]">GPS Stamp</span>
                    <span className="font-mono text-emerald-700 font-bold">
                      {geo.latitude ? `${geo.latitude}, ${geo.longitude}` : 'Pending field tagging'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="p-3 bg-amber-50 rounded-lg border border-amber-200 text-[11px] text-amber-900 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  <strong>Offline Resilience:</strong> If working without mobile cellular reception, selecting "Save Offline Draft" will preserve this registration locally in IndexedDB until sync is executed.
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer Controls */}
        <div className="bg-stone-50 border-t border-stone-200 p-4 flex items-center justify-between gap-3">
          {currentStep > 1 ? (
            <button
              onClick={handleBack}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 font-semibold text-xs"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Previous</span>
            </button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            {currentStep < 4 ? (
              <button
                onClick={handleNext}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-xs shadow-xs"
              >
                <span>Continue</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <>
                <button
                  onClick={() => handleComplete(true)}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-semibold text-xs"
                >
                  <Save className="w-4 h-4 text-amber-700" />
                  <span>Save Offline Draft</span>
                </button>

                <button
                  onClick={() => handleComplete(false)}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs shadow-xs"
                >
                  <Send className="w-4 h-4" />
                  <span>Submit to Registry</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
