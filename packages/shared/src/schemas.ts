import { z } from 'zod';

export const USER_ROLES = [
  'Administrator',
  'Field Officer',
  'Field Supervisor',
  'Registration Officer',
  'Warehouse Officer',
  'Management Viewer',
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export const FARMER_STATUSES = [
  'Active',
  'Pending Verification',
  'Suspended',
] as const;
export type FarmerStatus = (typeof FARMER_STATUSES)[number];

export const GENDERS = ['Male', 'Female', 'Other'] as const;
export type Gender = (typeof GENDERS)[number];

export const PLOT_STATUSES = [
  'Active',
  'Fallow',
  'Harvested',
  'Inspection Due',
] as const;
export type PlotStatus = (typeof PLOT_STATUSES)[number];

export const TRANSACTION_TYPES = [
  'RECEIPT',
  'ISSUE',
  'TRANSFER',
  'DISPATCH',
  'RETURN',
  'ADJUSTMENT',
] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export const SYNC_STATUSES = [
  'synced',
  'local_draft',
  'pending_sync',
  'syncing',
  'conflict',
  'error',
] as const;
export type SyncStatus = (typeof SYNC_STATUSES)[number];

export const CONFLICT_STATUSES = [
  'PENDING_SUPERVISOR_REVIEW',
  'RESOLVED_KEEP_SERVER',
  'RESOLVED_ACCEPT_CLIENT',
  'RESOLVED_MERGED',
  'DISMISSED',
] as const;
export type ConflictStatus = (typeof CONFLICT_STATUSES)[number];

export const latLngSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export type LatLng = z.infer<typeof latLngSchema>;

export const agroHubSchema = z.object({
  id: z.string().uuid().or(z.string().min(1)),
  hubCode: z.string().min(2).max(32),
  name: z.string().min(2).max(120),
  state: z.string().min(2).max(80),
  managedLgas: z.array(z.string().min(1)).min(1),
  managerName: z.string().min(2).max(100),
  managerPhone: z.string().min(6).max(24),
  version: z.number().int().min(1).default(1),
});
export type AgroHub = z.infer<typeof agroHubSchema>;

export const farmerGroupSchema = z.object({
  id: z.string().min(1),
  groupCode: z.string().min(2).max(32),
  name: z.string().min(2).max(120),
  lga: z.string().min(2).max(80),
  hubId: z.string().min(1),
  hubName: z.string().optional(),
  groupHeadFarmerId: z.string().optional().nullable(),
  groupHeadName: z.string().min(2).max(100),
  groupHeadPhone: z.string().min(6).max(24),
  cooperative: z.string().optional().nullable(),
  version: z.number().int().min(1).default(1),
});
export type FarmerGroup = z.infer<typeof farmerGroupSchema>;

export const farmerInputSchema = z.object({
  id: z.string().min(1),
  registrationNumber: z.string().min(3).max(32),
  fullName: z.string().min(2, 'Full name is required').max(120),
  nationalId: z.string().max(32).default(''),
  phone: z.string().min(6, 'Valid Nigerian phone number required').max(24),
  gender: z.enum(GENDERS),
  dateOfBirth: z.string().min(4).max(20),
  community: z.string().min(2, 'Community is required').max(80),
  lga: z.string().min(2, 'LGA is required').max(80),
  hubId: z.string().min(1, 'Agro Hub governing LGA is required'),
  farmerGroupId: z.string().min(1, 'Farmer must belong to strictly 1 Farmer Group'),
  cooperative: z.string().max(100).default(''),
  crops: z.array(z.string().min(1)).min(1, 'Select at least 1 crop'),
  primaryCrop: z.string().min(1),
  farmSizeEstimateHa: z.number().nonnegative().default(0),
  status: z.enum(FARMER_STATUSES).default('Pending Verification'),
  photoMediaId: z.string().optional().nullable(),
  photoUrl: z.string().optional().nullable(),
  nationalIdPhotoMediaId: z.string().optional().nullable(),
  gpsLatitude: z.number().min(-90).max(90).optional().nullable(),
  gpsLongitude: z.number().min(-180).max(180).optional().nullable(),
  gpsAccuracyMeters: z.number().nonnegative().optional().nullable(),
  baseVersion: z.number().int().min(0).default(1),
  version: z.number().int().min(1).default(1),
  updatedAt: z.string(),
});
export type FarmerRecord = z.infer<typeof farmerInputSchema>;

export const farmPlotInputSchema = z.object({
  id: z.string().min(1),
  plotCode: z.string().min(3).max(32),
  farmerId: z.string().min(1, 'Farm plot must belong strictly to 1 farmer'),
  locationName: z.string().min(2).max(120),
  lga: z.string().min(2).max(80),
  hubId: z.string().min(1),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  areaHectares: z.number().nonnegative(),
  perimeterMeters: z.number().nonnegative().default(0),
  gpsVerified: z.boolean().default(false),
  cropTypes: z.array(z.string().min(1)).min(1),
  soilType: z.string().max(80).default('Loam'),
  irrigationType: z.string().max(80).default('Rain-fed'),
  status: z.enum(PLOT_STATUSES).default('Active'),
  boundaryPolygon: z.array(latLngSchema).min(3, 'At least 3 GPS boundary corners are required'),
  healthScore: z.number().min(0).max(100).optional().nullable(),
  baseVersion: z.number().int().min(0).default(1),
  version: z.number().int().min(1).default(1),
  mappedAt: z.string(),
  updatedAt: z.string(),
});
export type FarmPlotRecord = z.infer<typeof farmPlotInputSchema>;

export const cropDefinitionSchema = z.object({
  id: z.string().min(1),
  cropCode: z.string().min(2).max(24),
  name: z.string().min(2).max(80),
  category: z.enum(['Cash Crop', 'Cereal', 'Legume', 'Root & Tuber', 'Horticulture']),
  expectedCycleDays: z.number().int().positive(),
  standardYieldKgPerHa: z.number().positive(),
  active: z.boolean().default(true),
});
export type CropDefinition = z.infer<typeof cropDefinitionSchema>;

export const cropPlantingCycleSchema = z.object({
  id: z.string().min(1),
  farmPlotId: z.string().min(1),
  farmerId: z.string().min(1),
  cropId: z.string().min(1),
  cropName: z.string().min(1),
  seasonName: z.string().min(2).max(64),
  variety: z.string().max(80).default('Standard Certified'),
  plantedAreaHa: z.number().positive(),
  plantingDate: z.string(),
  expectedHarvestDate: z.string().optional().nullable(),
  actualHarvestDate: z.string().optional().nullable(),
  expectedYieldKg: z.number().nonnegative().default(0),
  harvestedYieldKg: z.number().nonnegative().default(0),
  status: z.enum(['Planned', 'Vegetative', 'Flowering', 'Maturity', 'Harvested', 'Failed']),
});
export type CropPlantingCycle = z.infer<typeof cropPlantingCycleSchema>;

export const monitoringLogInputSchema = z.object({
  id: z.string().min(1),
  logNumber: z.string().min(3).max(32),
  farmPlotId: z.string().min(1),
  farmerId: z.string().min(1),
  visitDate: z.string().min(4),
  cropStage: z.string().min(2).max(80),
  pestSeverity: z.enum(['None', 'Low', 'Moderate', 'Severe']),
  pestNames: z.array(z.string()).default([]),
  weedPressure: z.enum(['Clean', 'Moderate', 'Heavy']),
  soilMoisture: z.enum(['Adequate', 'Dry', 'Waterlogged']),
  estimatedYieldBags: z.number().nonnegative(),
  issuesDetected: z.string().max(1000).default(''),
  recommendations: z.string().max(1000).default(''),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  gpsAccuracyMeters: z.number().nonnegative().optional().nullable(),
  photoMediaId: z.string().optional().nullable(),
  status: z.enum(['Submitted', 'Reviewed', 'Action Required']).default('Submitted'),
});
export type MonitoringLogRecord = z.infer<typeof monitoringLogInputSchema>;

export const warehouseTxInputSchema = z.object({
  id: z.string().min(1),
  idempotencyKey: z.string().min(8).max(128),
  warehouseId: z.string().min(1),
  destinationWarehouseId: z.string().optional().nullable(),
  itemId: z.string().min(1),
  transactionType: z.enum(TRANSACTION_TYPES),
  adjustmentDirection: z.enum(['INCREASE', 'DECREASE']).optional().nullable(),
  quantity: z.number().positive('Quantity must be strictly positive'),
  batchNumber: z.string().max(64).optional().nullable(),
  referenceDoc: z.string().min(2, 'Waybill/GRN/SIV reference is required').max(120),
  sourceDestination: z.string().min(2).max(200),
  authorizedBy: z.string().min(2, 'Authorizing supervisor is required').max(100),
  notes: z.string().max(500).optional().nullable(),
});
export type WarehouseTxInput = z.infer<typeof warehouseTxInputSchema>;

export const agriculturalProgrammeSchema = z.object({
  id: z.string().min(1),
  programmeCode: z.string().min(2).max(32),
  name: z.string().min(3).max(140),
  season: z.string().min(3).max(40),
  sponsor: z.string().min(2).max(120),
  hubId: z.string().optional().nullable(),
  targetCrops: z.array(z.string()).min(1),
  inputPackageSummary: z.string().max(500),
  expectedOfftakePricePerKgNgn: z.number().nonnegative().optional().nullable(),
  status: z.enum(['Draft', 'Active', 'Closed']),
  enrolledFarmerCount: z.number().int().nonnegative().default(0),
});
export type AgriculturalProgramme = z.infer<typeof agriculturalProgrammeSchema>;

export interface SyncConflictRecord {
  id: string;
  entityType: 'farmer' | 'farm_plot';
  entityId: string;
  entityLabel: string;
  hubId: string;
  lga: string;
  submittedByUserId: string;
  submittedByName: string;
  submittedAt: string;
  serverVersion: number;
  clientBaseVersion: number;
  serverSnapshot: Record<string, unknown>;
  clientSnapshot: Record<string, unknown>;
  conflictingFields: string[];
  status: ConflictStatus;
  resolutionNotes?: string | null;
  resolvedByName?: string | null;
  resolvedAt?: string | null;
}
