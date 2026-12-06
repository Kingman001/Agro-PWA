/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  UserRole,
  UserProfile,
  AgroHub,
  FarmerGroup,
  Farmer,
  FarmPlot,
  FieldMonitoringLog,
  WarehouseItem,
  WarehouseTransaction,
  AuditLogEntry,
  OfflineDraft,
  CallTarget,
} from './types';
import {
  SAMPLE_USERS,
  INITIAL_AGRO_HUBS,
  INITIAL_FARMER_GROUPS,
  INITIAL_FARMERS,
  INITIAL_PLOTS,
  INITIAL_MONITORING_LOGS,
  INITIAL_WAREHOUSE_ITEMS,
  INITIAL_WAREHOUSE_TRANSACTIONS,
  INITIAL_AUDIT_LOGS,
} from './services/sampleData';
import { calculateItemBalances } from './services/inventoryLedger';
import { getHubForLga } from './services/geoUtils';
import { offlineStorage } from './services/offlineStorage';
import { auth, logoutUser, syncUserProfile } from './services/firebase';
import { onAuthStateChanged } from 'firebase/auth';

import { LoginScreen } from './components/auth/LoginScreen';
import { Header } from './components/common/Header';
import { Sidebar, AppModuleId } from './components/common/Sidebar';
import { OfflineBanner } from './components/common/OfflineBanner';
import { CallDialogModal } from './components/common/CallDialogModal';

import { DashboardModule } from './components/dashboard/DashboardModule';
import { FarmerRegistryModule } from './components/registry/FarmerRegistryModule';
import { FarmerRegistrationWizard } from './components/registry/FarmerRegistrationWizard';
import { FarmMapsModule } from './components/mapping/FarmMapsModule';
import { FieldMonitoringModule } from './components/monitoring/FieldMonitoringModule';
import { MonitoringFormModal } from './components/monitoring/MonitoringFormModal';
import { WarehouseModule } from './components/warehouse/WarehouseModule';
import { NewTransactionModal } from './components/warehouse/NewTransactionModal';
import { ReportsModule } from './components/reports/ReportsModule';
import { UserManagementModule } from './components/users/UserManagementModule';
import { SettingsAuditModule } from './components/settings/SettingsAuditModule';
import { Sprout } from 'lucide-react';

export default function App() {
  // Authentication State
  const [authenticatedUser, setAuthenticatedUser] = useState<UserProfile | null>(() => {
    try {
      const saved = localStorage.getItem('glean_auth_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [authChecking, setAuthChecking] = useState<boolean>(true);

  // Navigation & Role State
  const [currentModule, setCurrentModule] = useState<AppModuleId>('dashboard');
  const [availableUsers, setAvailableUsers] = useState<UserProfile[]>(SAMPLE_USERS);
  const [activeRole, setActiveRole] = useState<UserRole>(
    authenticatedUser?.role || 'Administrator'
  );
  const [currentUser, setCurrentUser] = useState<UserProfile>(
    authenticatedUser || SAMPLE_USERS[0]
  );
  const [isSidebarMobileOpen, setIsSidebarMobileOpen] = useState(false);

  // Core Agricultural Operational Data
  const [agroHubs] = useState<AgroHub[]>(INITIAL_AGRO_HUBS);
  const [farmerGroups] = useState<FarmerGroup[]>(INITIAL_FARMER_GROUPS);
  const [farmers, setFarmers] = useState<Farmer[]>(INITIAL_FARMERS);
  const [plots, setPlots] = useState<FarmPlot[]>(INITIAL_PLOTS);
  const [monitoringLogs, setMonitoringLogs] = useState<FieldMonitoringLog[]>(INITIAL_MONITORING_LOGS);
  const [warehouseItems] = useState<WarehouseItem[]>(INITIAL_WAREHOUSE_ITEMS);
  const [transactions, setTransactions] = useState<WarehouseTransaction[]>(INITIAL_WAREHOUSE_TRANSACTIONS);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(INITIAL_AUDIT_LOGS);

  // Offline drafts in IndexedDB
  const [offlineDrafts, setOfflineDrafts] = useState<OfflineDraft[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);

  // Global Quick Modals
  const [isRegisterWizardOpen, setIsRegisterWizardOpen] = useState(false);
  const [isMonitoringModalOpen, setIsMonitoringModalOpen] = useState(false);
  const [isNewTxModalOpen, setIsNewTxModalOpen] = useState(false);
  const [activeCallTarget, setActiveCallTarget] = useState<CallTarget | null>(null);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        try {
          const profile = await syncUserProfile(firebaseUser);
          setAuthenticatedUser(profile);
          setCurrentUser(profile);
          setActiveRole(profile.role);
          localStorage.setItem('glean_auth_user', JSON.stringify(profile));

          setAvailableUsers((prev) => {
            if (!prev.some((u) => u.uid === profile.uid)) {
              return [profile, ...prev];
            }
            return prev;
          });
        } catch (err) {
          console.warn('Could not sync user profile from Firestore:', err);
        }
      } else {
        const stored = localStorage.getItem('glean_auth_user');
        if (stored) {
          try {
            const profile = JSON.parse(stored);
            setAuthenticatedUser(profile);
            setCurrentUser(profile);
            setActiveRole(profile.role);
          } catch {
            setAuthenticatedUser(null);
          }
        } else {
          setAuthenticatedUser(null);
        }
      }
      setAuthChecking(false);
    });

    return () => unsubscribe();
  }, []);

  // Synchronize persona when role changes
  const handleRoleChange = (newRole: UserRole) => {
    setActiveRole(newRole);
    const matchedUser = availableUsers.find((u) => u.role === newRole);
    if (matchedUser) {
      setCurrentUser(matchedUser);
    }
  };

  const handleSelectUser = (user: UserProfile) => {
    setCurrentUser(user);
    setActiveRole(user.role);
  };

  // Strictly compute warehouse stock balances from transaction ledger
  const warehouseBalances = useMemo(() => {
    return calculateItemBalances(warehouseItems, transactions);
  }, [warehouseItems, transactions]);

  // Load IndexedDB drafts on mount
  useEffect(() => {
    async function loadDrafts() {
      try {
        const drafts = await offlineStorage.getAllDrafts();
        setOfflineDrafts(drafts);
      } catch (err) {
        console.warn('Could not read IndexedDB drafts:', err);
      }
    }
    loadDrafts();
  }, []);

  // Helper to record audit log
  const logAuditEvent = (action: string, targetEntity: string, targetId: string, details: string) => {
    const newEntry: AuditLogEntry = {
      id: `aud-${Date.now()}`,
      timestamp: new Date().toISOString(),
      actorUid: currentUser.uid,
      actorName: currentUser.displayName,
      actorRole: activeRole,
      action,
      targetEntity,
      targetId,
      details,
    };
    setAuditLogs((prev) => [newEntry, ...prev]);
  };

  // --- Auth Handlers ---
  const handleLoginSuccess = (profile: UserProfile) => {
    setAuthenticatedUser(profile);
    setCurrentUser(profile);
    setActiveRole(profile.role);
    localStorage.setItem('glean_auth_user', JSON.stringify(profile));

    setAvailableUsers((prev) => {
      if (!prev.some((u) => u.uid === profile.uid)) {
        return [profile, ...prev];
      }
      return prev;
    });

    logAuditEvent('USER_LOGIN_SUCCESS', 'Auth', profile.uid, `User signed in with role ${profile.role}`);
  };

  const handleSignOut = async () => {
    logAuditEvent('USER_SIGN_OUT', 'Auth', currentUser.uid, 'User initiated sign out');
    try {
      await logoutUser();
    } catch {
      // Ignore if offline
    }
    localStorage.removeItem('glean_auth_user');
    setAuthenticatedUser(null);
  };

  // --- Operational Handlers ---
  const handleAddFarmer = async (farmer: Farmer, isDraft: boolean) => {
    setFarmers((prev) => [farmer, ...prev]);

    if (isDraft) {
      const drafts = await offlineStorage.getAllDrafts();
      setOfflineDrafts(drafts);
    }

    logAuditEvent(
      isDraft ? 'FARMER_SAVED_LOCAL_DRAFT' : 'FARMER_ENROLLED_REGISTRY',
      'Farmer',
      farmer.id,
      `Registered ${farmer.fullName} (${farmer.registrationNumber}) under ${farmer.hubName} / Group: ${farmer.farmerGroupName}`
    );
  };

  const handleUpdateFarmerStatus = (farmerId: string, newStatus: Farmer['status']) => {
    setFarmers((prev) =>
      prev.map((f) => (f.id === farmerId ? { ...f, status: newStatus, updatedAt: new Date().toISOString() } : f))
    );
    logAuditEvent('FARMER_STATUS_UPDATED', 'Farmer', farmerId, `Changed status to ${newStatus}`);
  };

  const handleAddPlot = (newPlot: FarmPlot) => {
    const updatedPlots = [newPlot, ...plots];
    setPlots(updatedPlots);

    // Sync single owner farmer's crop diversity and mapped total hectares
    setFarmers((prev) =>
      prev.map((f) => {
        if (f.id !== newPlot.farmerId) return f;
        const ownerPlots = updatedPlots.filter((p) => p.farmerId === f.id);
        const totalMappedHa = ownerPlots.reduce((sum, p) => sum + p.areaHectares, 0);
        const mergedCrops = Array.from(new Set([...f.crops, ...newPlot.cropTypes]));
        return {
          ...f,
          crops: mergedCrops,
          primaryCrop: mergedCrops[0] || f.primaryCrop,
          farmSizeEstimateHa: Number(totalMappedHa.toFixed(2)),
          updatedAt: new Date().toISOString(),
        };
      })
    );

    logAuditEvent(
      'FARM_PLOT_GPS_MAPPED',
      'FarmPlot',
      newPlot.id,
      `Mapped ${newPlot.plotCode} (${newPlot.areaHectares} Ha, ${newPlot.perimeterMeters || 0}m) for farmer ${newPlot.farmerName} under ${newPlot.hubName}`
    );
  };

  const handleAddMonitoringLog = async (log: FieldMonitoringLog, isDraft: boolean) => {
    setMonitoringLogs((prev) => [log, ...prev]);

    if (isDraft) {
      const drafts = await offlineStorage.getAllDrafts();
      setOfflineDrafts(drafts);
    }

    logAuditEvent(
      isDraft ? 'INSPECTION_SAVED_LOCAL_DRAFT' : 'INSPECTION_LOGGED',
      'FieldMonitoringLog',
      log.id,
      `Inspected plot ${log.plotCode} (Pest Severity: ${log.pestSeverity})`
    );
  };

  const handleUpdateLogStatus = (logId: string, status: FieldMonitoringLog['status']) => {
    setMonitoringLogs((prev) =>
      prev.map((l) =>
        l.id === logId
          ? {
              ...l,
              status,
              reviewedBy: currentUser.displayName,
              reviewedAt: new Date().toISOString(),
            }
          : l
      )
    );
    logAuditEvent('INSPECTION_REVIEWED', 'FieldMonitoringLog', logId, `Updated status to ${status}`);
  };

  const handleRecordTransaction = (tx: WarehouseTransaction) => {
    setTransactions((prev) => [tx, ...prev]);
    logAuditEvent(
      'STOCK_LEDGER_TRANSACTION_RECORDED',
      'WarehouseTransaction',
      tx.id,
      `${tx.transactionType} of ${tx.quantity} ${tx.unitOfMeasure} for ${tx.itemName} (${tx.referenceDoc})`
    );
  };

  const handleInitiateCall = (target: CallTarget) => {
    setActiveCallTarget(target);
  };

  const handleLogCall = (target: CallTarget, note: string) => {
    logAuditEvent(
      'CALL_INITIATED',
      target.recipientRole,
      target.farmerId || target.phone,
      `Call to ${target.recipientName} (${target.phone}): ${note}`
    );
  };

  const handleSyncAllDrafts = async () => {
    setIsSyncing(true);
    await new Promise((resolve) => setTimeout(resolve, 1000));

    setFarmers((prev) =>
      prev.map((f) => (f.syncStatus === 'local_draft' ? { ...f, syncStatus: 'synced' } : f))
    );
    setMonitoringLogs((prev) =>
      prev.map((m) => (m.syncStatus === 'local_draft' ? { ...m, syncStatus: 'synced' } : m))
    );

    for (const d of offlineDrafts) {
      await offlineStorage.deleteDraft(d.id);
    }
    setOfflineDrafts([]);
    setIsSyncing(false);

    logAuditEvent('OFFLINE_DRAFTS_SYNCHRONIZED', 'System', 'IndexedDB', 'Synchronized pending local drafts to registry');
  };

  const handleClearDrafts = async () => {
    for (const d of offlineDrafts) {
      await offlineStorage.deleteDraft(d.id);
    }
    setOfflineDrafts([]);
  };

  // CSV Import handlers enforcing LGA -> Hub & Single Farmer Group invariants
  const handleImportFarmers = (importedRows: Record<string, string>[]) => {
    const imported: Farmer[] = importedRows.map((r, i) => {
      const rowLga = r.lga || r.LGA || r.district || 'Oyo Oke-Ogun';
      const resolvedHub = getHubForLga(rowLga, agroHubs) || agroHubs[0];
      const matchedGroup =
        farmerGroups.find((g) => g.lga.toLowerCase() === rowLga.toLowerCase()) ||
        farmerGroups.find((g) => g.hubId === resolvedHub.id) ||
        farmerGroups[0];
      const rawCrops = (r.crops || r.primaryCrop || 'Cocoa')
        .split(/[,;|]/)
        .map((c) => c.trim())
        .filter(Boolean);
      const crops = rawCrops.length > 0 ? rawCrops : ['Cocoa'];

      return {
        id: `frm-imp-${Date.now()}-${i}`,
        registrationNumber:
          r.registrationNumber ||
          r.RegistrationNumber ||
          `GA-NG-2026-${Math.floor(1000 + Math.random() * 9000)}`,
        fullName: r.fullName || r.FarmerName || r['Farmer Full Name'] || 'Unknown Farmer',
        nationalId: r.nationalId || r.NationalId || 'N/A',
        phone: r.phone || r.Phone || 'N/A',
        gender: (r.gender as any) || 'Male',
        dateOfBirth: r.dateOfBirth || '1985-01-01',
        community: r.community || 'N/A',
        lga: rowLga,
        district: rowLga,
        hubId: resolvedHub.id,
        hubName: resolvedHub.name,
        farmerGroupId: matchedGroup.id,
        farmerGroupName: matchedGroup.name,
        groupHeadName: matchedGroup.groupHeadName,
        groupHeadPhone: matchedGroup.groupHeadPhone,
        cooperative: r.cooperative || matchedGroup.cooperative || matchedGroup.name,
        crops,
        primaryCrop: crops[0],
        farmSizeEstimateHa: parseFloat(r.farmSizeEstimateHa || r['Land (Ha)']) || 2.5,
        status: 'Active',
        registeredBy: currentUser.uid,
        registeredByName: currentUser.displayName,
        registeredAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        syncStatus: 'synced',
      };
    });

    setFarmers((prev) => [...imported, ...prev]);
    logAuditEvent('FARMER_REGISTRY_CSV_IMPORTED', 'Farmer', 'Bulk', `Imported ${imported.length} smallholders via CSV`);
  };

  const handleImportMonitoringLogs = (rows: Record<string, string>[]) => {
    logAuditEvent('MONITORING_LOGS_CSV_IMPORTED', 'FieldMonitoringLog', 'Bulk', `Parsed ${rows.length} CSV survey logs`);
  };

  const handleImportTransactions = (rows: Record<string, string>[]) => {
    logAuditEvent('STOCK_LEDGER_CSV_IMPORTED', 'WarehouseTransaction', 'Bulk', `Parsed ${rows.length} CSV ledger rows`);
  };

  // 1. Initial Checking Loader
  if (authChecking) {
    return (
      <div className="min-h-screen bg-stone-900 flex flex-col items-center justify-center text-white space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-emerald-600 flex items-center justify-center text-white animate-pulse">
          <Sprout className="w-6 h-6 text-emerald-100" />
        </div>
        <div className="text-center space-y-1">
          <h2 className="text-base font-bold tracking-tight">Glean Agro Operations</h2>
          <p className="text-xs text-stone-400">Verifying session credentials & security keys...</p>
        </div>
      </div>
    );
  }

  // 2. Unauthenticated Gate: Users MUST log in before using app
  if (!authenticatedUser) {
    return <LoginScreen onLoginSuccess={handleLoginSuccess} />;
  }

  // 3. Authenticated App Experience
  return (
    <div className="min-h-screen bg-stone-100 flex flex-col text-stone-900 font-sans selection:bg-emerald-200">
      {/* Top Application Header with Sign Out Button */}
      <Header
        currentUser={currentUser}
        availableUsers={availableUsers}
        onSelectUser={handleSelectUser}
        onToggleSidebar={() => setIsSidebarMobileOpen((prev) => !prev)}
        activeRole={activeRole}
        onRoleChange={handleRoleChange}
        onSignOut={handleSignOut}
      />

      {/* Offline Connectivity & Draft Alert Banner */}
      <OfflineBanner
        draftsCount={offlineDrafts.length}
        onSyncAll={handleSyncAllDrafts}
        isSyncing={isSyncing}
      />

      {/* Main Responsive Layout */}
      <div className="flex-1 flex overflow-hidden">
        {/* Navigation Sidebar */}
        <Sidebar
          currentModule={currentModule}
          onSelectModule={(mod) => setCurrentModule(mod)}
          activeRole={activeRole}
          isOpenMobile={isSidebarMobileOpen}
          onCloseMobile={() => setIsSidebarMobileOpen(false)}
          pendingDraftsCount={offlineDrafts.length}
        />

        {/* Workspace Canvas */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div className="max-w-7xl mx-auto">
            {currentModule === 'dashboard' && (
              <DashboardModule
                farmers={farmers}
                plots={plots}
                monitoringLogs={monitoringLogs}
                warehouseBalances={warehouseBalances}
                transactions={transactions}
                activeRole={activeRole}
                onNavigate={(mod) => setCurrentModule(mod)}
                onOpenRegisterFarmer={() => setIsRegisterWizardOpen(true)}
                onOpenNewMonitoring={() => setIsMonitoringModalOpen(true)}
                onOpenNewTransaction={() => setIsNewTxModalOpen(true)}
              />
            )}

            {currentModule === 'registry' && (
              <FarmerRegistryModule
                farmers={farmers}
                plots={plots}
                monitoringLogs={monitoringLogs}
                agroHubs={agroHubs}
                farmerGroups={farmerGroups}
                onAddFarmer={handleAddFarmer}
                onUpdateFarmerStatus={handleUpdateFarmerStatus}
                onImportFarmers={handleImportFarmers}
                onAddPlot={handleAddPlot}
                onInitiateCall={handleInitiateCall}
                activeRole={activeRole}
                currentUserId={currentUser.uid}
                currentUserName={currentUser.displayName}
              />
            )}

            {currentModule === 'mapping' && (
              <FarmMapsModule
                plots={plots}
                farmers={farmers}
                agroHubs={agroHubs}
                activeRole={activeRole}
                currentUserId={currentUser.uid}
                onAddPlot={handleAddPlot}
                onInitiateCall={handleInitiateCall}
              />
            )}

            {currentModule === 'monitoring' && (
              <FieldMonitoringModule
                logs={monitoringLogs}
                plots={plots}
                onAddLog={handleAddMonitoringLog}
                onUpdateLogStatus={handleUpdateLogStatus}
                onImportLogs={handleImportMonitoringLogs}
                activeRole={activeRole}
                currentUserId={currentUser.uid}
                currentUserName={currentUser.displayName}
              />
            )}

            {currentModule === 'warehouse' && (
              <WarehouseModule
                items={warehouseItems}
                transactions={transactions}
                balances={warehouseBalances}
                onRecordTransaction={handleRecordTransaction}
                onImportTransactions={handleImportTransactions}
                activeRole={activeRole}
                currentUserId={currentUser.uid}
                currentUserName={currentUser.displayName}
              />
            )}

            {currentModule === 'reports' && (
              <ReportsModule
                farmers={farmers}
                plots={plots}
                monitoringLogs={monitoringLogs}
                balances={warehouseBalances}
                agroHubs={agroHubs}
                farmerGroups={farmerGroups}
                onInitiateCall={handleInitiateCall}
                activeRole={activeRole}
              />
            )}

            {currentModule === 'users' && (
              <UserManagementModule
                users={availableUsers}
                onAddUser={(u) => setAvailableUsers((prev) => [...prev, u])}
                activeRole={activeRole}
              />
            )}

            {currentModule === 'settings' && (
              <SettingsAuditModule
                auditLogs={auditLogs}
                offlineDrafts={offlineDrafts}
                onClearDrafts={handleClearDrafts}
                activeRole={activeRole}
              />
            )}
          </div>
        </main>
      </div>

      {/* Global Quick Action Modals */}
      {isRegisterWizardOpen && (
        <FarmerRegistrationWizard
          onClose={() => setIsRegisterWizardOpen(false)}
          onSaveFarmer={handleAddFarmer}
          activeRole={activeRole}
          currentUserId={currentUser.uid}
          currentUserName={currentUser.displayName}
          agroHubs={agroHubs}
          farmerGroups={farmerGroups}
        />
      )}

      {isMonitoringModalOpen && (
        <MonitoringFormModal
          plots={plots}
          onClose={() => setIsMonitoringModalOpen(false)}
          onSubmitLog={handleAddMonitoringLog}
          activeRole={activeRole}
          currentUserId={currentUser.uid}
          currentUserName={currentUser.displayName}
        />
      )}

      {isNewTxModalOpen && (
        <NewTransactionModal
          items={warehouseItems}
          balances={warehouseBalances}
          onClose={() => setIsNewTxModalOpen(false)}
          onRecordTransaction={handleRecordTransaction}
          activeRole={activeRole}
          currentUserId={currentUser.uid}
          currentUserName={currentUser.displayName}
        />
      )}

      {/* Voice Call Initiation & Audit Modal */}
      {activeCallTarget && (
        <CallDialogModal
          target={activeCallTarget}
          onClose={() => setActiveCallTarget(null)}
          onLogCall={handleLogCall}
        />
      )}
    </div>
  );
}
