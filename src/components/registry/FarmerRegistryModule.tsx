import React, { useState, useMemo } from 'react';
import {
  PlusCircle,
  ExternalLink,
  Phone,
  Users,
  Building2,
  Search,
  X,
  SlidersHorizontal,
} from 'lucide-react';
import {
  AgroHub,
  CallTarget,
  Farmer,
  FarmerGroup,
  FarmPlot,
  FieldMonitoringLog,
  UserRole,
} from '../../types';
import { SpreadsheetTable, ColumnDef, SavedView } from '../common/SpreadsheetTable';
import { FarmerDetailModal } from './FarmerDetailModal';
import { FarmerRegistrationWizard } from './FarmerRegistrationWizard';
import { FarmPlotMapperModal } from '../mapping/FarmPlotMapperModal';

interface RegistryProps {
  farmers: Farmer[];
  plots: FarmPlot[];
  monitoringLogs: FieldMonitoringLog[];
  agroHubs: AgroHub[];
  farmerGroups: FarmerGroup[];
  onAddFarmer: (farmer: Farmer, isDraft: boolean) => void;
  onUpdateFarmerStatus: (farmerId: string, newStatus: Farmer['status']) => void;
  onImportFarmers: (rows: Record<string, string>[]) => void;
  onAddPlot: (plot: FarmPlot) => void;
  onInitiateCall: (target: CallTarget) => void;
  activeRole: UserRole;
  currentUserId: string;
  currentUserName: string;
}

export const FarmerRegistryModule: React.FC<RegistryProps> = ({
  farmers,
  plots,
  monitoringLogs,
  agroHubs,
  farmerGroups,
  onAddFarmer,
  onUpdateFarmerStatus,
  onImportFarmers,
  onAddPlot,
  onInitiateCall,
  activeRole,
  currentUserId,
  currentUserName,
}) => {
  const [selectedFarmer, setSelectedFarmer] = useState<Farmer | null>(null);
  const [showWizard, setShowWizard] = useState(false);
  const [mapPlotForFarmerId, setMapPlotForFarmerId] = useState<string | null>(null);
  const [activeViewId, setActiveViewId] = useState('all');
  const [showGroupsDirectory, setShowGroupsDirectory] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusQuickFilter, setStatusQuickFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');

  const canRegister = ['Administrator', 'Registration Officer', 'Field Officer'].includes(activeRole);
  const canModifyStatus = ['Administrator', 'Field Supervisor'].includes(activeRole);

  // Map groupId -> FarmerGroup for fast lookup during full-text search & rendering
  const groupLookup = useMemo(() => {
    const map = new Map<string, FarmerGroup>();
    farmerGroups.forEach((g) => map.set(g.id, g));
    return map;
  }, [farmerGroups]);

  // Full-text search + Active vs. Inactive quick filter
  const filteredFarmers = useMemo(() => {
    const tokens = searchQuery
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    return farmers.filter((f) => {
      if (statusQuickFilter === 'ACTIVE' && f.status !== 'Active') {
        return false;
      }
      if (statusQuickFilter === 'INACTIVE' && f.status === 'Active') {
        return false;
      }

      if (tokens.length === 0) return true;

      const group = groupLookup.get(f.farmerGroupId);
      const searchableCorpus = [
        f.fullName,
        f.registrationNumber,
        f.id,
        f.farmerGroupId,
        group?.groupCode || '',
        f.farmerGroupName,
        f.community,
        f.lga,
        f.hubName,
        f.phone,
        f.nationalId,
        ...f.crops,
      ]
        .join(' ')
        .toLowerCase();

      return tokens.every((token) => searchableCorpus.includes(token));
    });
  }, [farmers, searchQuery, statusQuickFilter, groupLookup]);

  const filteredGroups = useMemo(() => {
    const tokens = searchQuery
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    return farmerGroups.filter((grp) => {
      const members = farmers.filter((f) => f.farmerGroupId === grp.id);
      const statusMatchedMembers =
        statusQuickFilter === 'ALL'
          ? members
          : members.filter((f) =>
              statusQuickFilter === 'ACTIVE' ? f.status === 'Active' : f.status !== 'Active'
            );

      if (statusQuickFilter !== 'ALL' && statusMatchedMembers.length === 0) {
        return false;
      }

      if (tokens.length === 0) return true;

      const searchableCorpus = [
        grp.id,
        grp.groupCode,
        grp.name,
        grp.lga,
        grp.hubName,
        grp.groupHeadName,
        ...members.flatMap((m) => [m.fullName, m.registrationNumber, m.community]),
      ]
        .join(' ')
        .toLowerCase();

      return tokens.every((token) => searchableCorpus.includes(token));
    });
  }, [farmerGroups, farmers, searchQuery, statusQuickFilter]);

  const activeCount = useMemo(
    () => farmers.filter((f) => f.status === 'Active').length,
    [farmers]
  );
  const inactiveCount = useMemo(
    () => farmers.filter((f) => f.status !== 'Active').length,
    [farmers]
  );

  // Extract unique filter options
  const lgaOptions = useMemo(
    () => Array.from(new Set(farmers.map((f) => f.lga))),
    [farmers]
  );
  const hubOptions = useMemo(
    () => Array.from(new Set(farmers.map((f) => f.hubName))),
    [farmers]
  );
  const groupOptions = useMemo(
    () => Array.from(new Set(farmers.map((f) => f.farmerGroupName))),
    [farmers]
  );
  const cropOptions = useMemo(
    () => Array.from(new Set(farmers.flatMap((f) => f.crops))),
    [farmers]
  );

  const savedViews: SavedView<Farmer>[] = [
    {
      id: 'all',
      label: 'All Matching',
      predicate: () => true,
      badgeCount: filteredFarmers.length,
    },
    {
      id: 'active',
      label: 'Active & Verified',
      predicate: (f) => f.status === 'Active',
      badgeCount: filteredFarmers.filter((f) => f.status === 'Active').length,
    },
    {
      id: 'pending',
      label: 'Pending Verification',
      predicate: (f) => f.status === 'Pending Verification',
      badgeCount: filteredFarmers.filter((f) => f.status === 'Pending Verification').length,
    },
    {
      id: 'cocoa',
      label: 'Cocoa Growers',
      predicate: (f) => f.crops.includes('Cocoa'),
      badgeCount: filteredFarmers.filter((f) => f.crops.includes('Cocoa')).length,
    },
    {
      id: 'multi_farm',
      label: 'Multi-Farm Owners',
      predicate: (f) => plots.filter((p) => p.farmerId === f.id).length > 1,
      badgeCount: filteredFarmers.filter((f) => plots.filter((p) => p.farmerId === f.id).length > 1).length,
    },
  ];

  const columns: ColumnDef<Farmer>[] = [
    {
      key: 'registrationNumber',
      header: 'Reg No.',
      width: '130px',
      sortable: true,
      render: (f) => (
        <span className="font-mono font-bold text-stone-900 flex items-center gap-1">
          {f.registrationNumber}
          {f.syncStatus === 'local_draft' && (
            <span
              className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"
              title="Local IndexedDB draft"
            />
          )}
        </span>
      ),
    },
    {
      key: 'fullName',
      header: 'Farmer Full Name',
      sortable: true,
      render: (f) => (
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-full bg-emerald-800 text-emerald-100 flex items-center justify-center font-bold text-xs shrink-0 overflow-hidden">
            {f.photoUrl ? (
              <img src={f.photoUrl} alt="" className="w-full h-full object-cover" />
            ) : (
              f.fullName.charAt(0)
            )}
          </div>
          <div>
            <div className="font-semibold text-stone-900">{f.fullName}</div>
            <div className="text-[10px] text-stone-500 font-mono">{f.phone}</div>
          </div>
        </div>
      ),
    },
    {
      key: 'hubName',
      header: 'Agro Hub & LGA',
      sortable: true,
      filterable: true,
      filterOptions: hubOptions,
      render: (f) => (
        <div>
          <div className="text-stone-900 font-semibold">{f.hubName}</div>
          <div className="text-[10px] text-stone-500">
            {f.lga} • {f.community}
          </div>
        </div>
      ),
    },
    {
      key: 'farmerGroupName',
      header: 'Farmer Group & Head',
      sortable: true,
      filterable: true,
      filterOptions: groupOptions,
      render: (f) => {
        const grp = groupLookup.get(f.farmerGroupId);
        return (
          <div>
            <div className="text-stone-800 font-medium">{f.farmerGroupName}</div>
            <div className="text-[10px] text-stone-500">
              <span className="font-mono font-semibold text-emerald-800">
                {grp?.groupCode || f.farmerGroupId}
              </span>{' '}
              • Head: {grp?.groupHeadName || f.groupHeadName || 'Assigned'}
            </div>
          </div>
        );
      },
    },
    {
      key: 'primaryCrop',
      header: 'Crops',
      sortable: true,
      filterable: true,
      filterOptions: cropOptions,
      render: (f) => (
        <div className="flex flex-wrap gap-1 max-w-[180px]">
          {f.crops.map((crop) => (
            <span
              key={crop}
              className="px-1.5 py-0.5 rounded bg-stone-100 text-stone-800 font-medium text-[10px]"
            >
              {crop}
            </span>
          ))}
        </div>
      ),
    },
    {
      key: 'farmSizeEstimateHa',
      header: 'Farms & Area',
      sortable: true,
      align: 'right',
      render: (f) => {
        const ownedPlots = plots.filter((p) => p.farmerId === f.id);
        return (
          <div className="text-right">
            <span className="font-mono font-bold text-stone-800 block">
              {Number(f.farmSizeEstimateHa).toFixed(1)} Ha
            </span>
            <span className="text-[10px] text-emerald-700 font-semibold">
              {ownedPlots.length} {ownedPlots.length === 1 ? 'plot' : 'plots'}
            </span>
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      filterable: true,
      filterOptions: ['Active', 'Pending Verification', 'Suspended'],
      render: (f) => {
        if (canModifyStatus) {
          return (
            <select
              value={f.status}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => onUpdateFarmerStatus(f.id, e.target.value as any)}
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border cursor-pointer ${
                f.status === 'Active'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                  : 'bg-amber-50 text-amber-800 border-amber-300'
              }`}
            >
              <option value="Active">Active</option>
              <option value="Pending Verification">Pending</option>
              <option value="Suspended">Suspended</option>
            </select>
          );
        }

        return (
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold inline-block ${
              f.status === 'Active'
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : 'bg-amber-50 text-amber-800 border border-amber-200'
            }`}
          >
            {f.status}
          </span>
        );
      },
    },
    {
      key: 'actions',
      header: 'Actions',
      sortable: false,
      align: 'center',
      render: (f) => (
        <div className="flex items-center justify-center gap-1">
          <button
            onClick={(e) => {
              e.stopPropagation();
              onInitiateCall({
                recipientName: f.fullName,
                recipientRole: 'Farmer',
                phone: f.phone,
                farmerId: f.id,
                groupName: f.farmerGroupName,
                hubName: f.hubName,
              });
            }}
            className="p-1.5 rounded text-emerald-700 hover:text-white hover:bg-emerald-700 transition"
            title={`Call ${f.fullName} (${f.phone})`}
          >
            <Phone className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              setSelectedFarmer(f);
            }}
            className="p-1.5 rounded text-stone-500 hover:text-emerald-700 hover:bg-stone-100 transition"
            title="Open farmer dossier"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>
      ),
    },
  ];

  // Unused lgaOptions check just to keep filter options handy if needed
  void lgaOptions;

  return (
    <div className="space-y-4">
      {/* Sub-navigation bar between Farmer Table and Farmer Groups & Heads */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-xl border border-stone-200 px-4 py-2.5 shadow-2xs">
        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setShowGroupsDirectory(false)}
            className={`px-3 py-1.5 rounded-lg font-semibold transition ${
              !showGroupsDirectory
                ? 'bg-emerald-700 text-white'
                : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            Farmers Master Table ({filteredFarmers.length})
          </button>
          <button
            type="button"
            onClick={() => setShowGroupsDirectory(true)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold transition ${
              showGroupsDirectory
                ? 'bg-emerald-700 text-white'
                : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Farmer Groups & Group Heads ({filteredGroups.length})</span>
          </button>
        </div>

        <span className="text-[11px] text-stone-500 flex items-center gap-1.5">
          <Building2 className="w-3.5 h-3.5 text-emerald-700" />
          <span>{agroHubs.length} Glean Agro Hubs governing LGAs</span>
        </span>
      </div>

      {/* Dedicated Full-Text Search Bar & Active/Inactive Quick-Filter Dropdown */}
      <div className="bg-white rounded-xl border border-stone-200 p-3.5 shadow-2xs flex flex-col sm:flex-row sm:items-center gap-3 text-xs">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search farmers by name, registration ID (GA-NG-...), farmer group ID (GRP-...), or community..."
            aria-label="Full-text search farmers"
            className="w-full pl-9 pr-8 py-2 bg-stone-50 border border-stone-200 rounded-lg text-xs text-stone-900 placeholder-stone-400 focus:bg-white focus:outline-none focus:ring-1 focus:ring-emerald-600 focus:border-emerald-600"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search query"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-stone-400 hover:text-stone-700 hover:bg-stone-200/70"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <label
            htmlFor="farmer-status-quick-filter"
            className="text-[11px] font-semibold text-stone-600 flex items-center gap-1"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-700" />
            <span>Status:</span>
          </label>
          <select
            id="farmer-status-quick-filter"
            value={statusQuickFilter}
            onChange={(e) =>
              setStatusQuickFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE')
            }
            className="bg-stone-50 border border-stone-200 rounded-lg px-3 py-2 text-xs font-semibold text-stone-800 focus:bg-white focus:outline-none focus:ring-1 focus:ring-emerald-600"
          >
            <option value="ALL">All Statuses ({farmers.length})</option>
            <option value="ACTIVE">Active ({activeCount})</option>
            <option value="INACTIVE">
              Inactive — Pending / Suspended ({inactiveCount})
            </option>
          </select>

          {(searchQuery.trim() !== '' || statusQuickFilter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setStatusQuickFilter('ALL');
              }}
              className="px-2.5 py-2 rounded-lg text-emerald-700 hover:text-emerald-900 hover:bg-emerald-50 font-semibold text-xs transition"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {!showGroupsDirectory ? (
        <SpreadsheetTable<Farmer>
          title="Farmer Registry Master Tracker"
          subtitle="Smallholder profiling, LGA-locked Agro Hubs, single Farmer Group membership & multi-crop tracking"
          data={filteredFarmers}
          columns={columns}
          keyExtractor={(f) => f.id}
          savedViews={savedViews}
          activeSavedViewId={activeViewId}
          onSelectSavedView={setActiveViewId}
          onRowClick={(f) => setSelectedFarmer(f)}
          exportFilename="glean-agro-farmer-registry"
          onImportData={onImportFarmers}
          hideSearchBar={true}
          actionButton={
            canRegister ? (
              <button
                onClick={() => setShowWizard(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-xs transition"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>Enroll Farmer</span>
              </button>
            ) : undefined
          }
        />
      ) : filteredGroups.length === 0 ? (
        <div className="bg-white rounded-xl border border-stone-200 p-10 text-center text-xs text-stone-500">
          No farmer groups match your current search or status filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredGroups.map((grp) => {
            const members = filteredFarmers.filter((f) => f.farmerGroupId === grp.id);
            const allGroupMembers = farmers.filter((f) => f.farmerGroupId === grp.id);
            const totalHa = allGroupMembers.reduce((sum, m) => sum + m.farmSizeEstimateHa, 0);
            return (
              <div
                key={grp.id}
                className="bg-white rounded-xl border border-stone-200 p-4 shadow-2xs flex flex-col justify-between space-y-3 text-xs"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                      {grp.groupCode} ({grp.id})
                    </span>
                    <span className="text-[11px] text-stone-500 font-semibold">
                      {members.length}/{allGroupMembers.length} {allGroupMembers.length === 1 ? 'member' : 'members'} • {totalHa.toFixed(1)} Ha
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-stone-900">{grp.name}</h3>
                  <div className="text-[11px] text-stone-600">
                    <div>
                      <strong>Hub:</strong> {grp.hubName}
                    </div>
                    <div>
                      <strong>LGA:</strong> {grp.lga}
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-stone-200 flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-stone-500 block font-semibold">
                      Group Head (Primary Contact)
                    </span>
                    <span className="font-bold text-stone-900 block">{grp.groupHeadName}</span>
                    <span className="font-mono text-[11px] text-stone-600">
                      {grp.groupHeadPhone}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onInitiateCall({
                        recipientName: grp.groupHeadName,
                        recipientRole: 'Farmer Group Head',
                        phone: grp.groupHeadPhone,
                        groupName: grp.name,
                        hubName: grp.hubName,
                      })
                    }
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold shrink-0"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>Call Head</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Farmer Detail Dossier Modal */}
      {selectedFarmer && (
        <FarmerDetailModal
          farmer={
            farmers.find((f) => f.id === selectedFarmer.id) || selectedFarmer
          }
          plots={plots}
          monitoringLogs={monitoringLogs}
          farmerGroups={farmerGroups}
          onClose={() => setSelectedFarmer(null)}
          onUpdateStatus={onUpdateFarmerStatus}
          onInitiateCall={onInitiateCall}
          onOpenMapPlot={(farmerId) => setMapPlotForFarmerId(farmerId)}
          activeRole={activeRole}
        />
      )}

      {/* Registration Wizard Modal */}
      {showWizard && (
        <FarmerRegistrationWizard
          onClose={() => setShowWizard(false)}
          onSaveFarmer={onAddFarmer}
          activeRole={activeRole}
          currentUserId={currentUserId}
          currentUserName={currentUserName}
          agroHubs={agroHubs}
          farmerGroups={farmerGroups}
        />
      )}

      {/* GPS Plot Mapper Modal launched from Dossier */}
      {mapPlotForFarmerId && (
        <FarmPlotMapperModal
          farmers={farmers}
          hubs={agroHubs}
          preselectedFarmerId={mapPlotForFarmerId}
          currentUserId={currentUserId}
          onClose={() => setMapPlotForFarmerId(null)}
          onSavePlot={onAddPlot}
        />
      )}
    </div>
  );
};
