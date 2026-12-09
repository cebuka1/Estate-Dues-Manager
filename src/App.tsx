import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  CreditCard,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import {
  auth,
  googleProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from './lib/firebase';
import {
  clearDemoEstateRecords,
  ensureAdminAccess,
  initializeDefaultSettingsIfMissing,
  subscribeAdmins,
  subscribeAuditLogs,
  subscribeEstateSettings,
  subscribePayments,
  subscribePaymentSubmissions,
  subscribeResidents,
} from './lib/estateService';
import {
  computeResidentSummaries,
  DEFAULT_ESTATE_SETTINGS,
  isResidentApproved,
} from './lib/formatters';
import type {
  AdminInvite,
  AdminUser,
  AuditLogEntry,
  EstateSettings,
  NavSection,
  PaymentRecord,
  PaymentSubmission,
  Resident,
} from './types/estate';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { DashboardView } from './components/DashboardView';
import { ResidentsView } from './components/ResidentsView';
import { RecordPaymentView } from './components/RecordPaymentView';
import { PaymentRecordsView } from './components/PaymentRecordsView';
import { OutstandingDuesView } from './components/OutstandingDuesView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { ReceiptModal } from './components/ReceiptModal';
import {
  TransferReceiptModal,
  type TransferReceiptTarget,
} from './components/TransferReceiptModal';

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'residents', label: 'Residents', icon: Users },
  { id: 'record-payment', label: 'Record Payment', icon: CreditCard },
  { id: 'payment-records', label: 'Payment Records', icon: FileText },
  { id: 'outstanding-dues', label: 'Outstanding Dues', icon: AlertCircle },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

function EstateDuesApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [settings, setSettings] = useState<EstateSettings>(DEFAULT_ESTATE_SETTINGS);
  const [residents, setResidents] = useState<Resident[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [paymentSubmissions, setPaymentSubmissions] = useState<PaymentSubmission[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [invites, setInvites] = useState<AdminInvite[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);
  const [clearingDemo, setClearingDemo] = useState(false);

  const [preselectedResidentId, setPreselectedResidentId] = useState<string | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<PaymentRecord | null>(null);
  const [activeTransferReceipt, setActiveTransferReceipt] =
    useState<TransferReceiptTarget | null>(null);
  const [focusApprovalsTrigger, setFocusApprovalsTrigger] = useState(0);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthError(null);
      if (!nextUser) {
        setIsAuthorized(false);
        setAuthReady(true);
        return;
      }

      try {
        const ok = await ensureAdminAccess(nextUser);
        setIsAuthorized(ok);
        if (ok) {
          await initializeDefaultSettingsIfMissing();
        }
      } catch (err) {
        setIsAuthorized(false);
        setAuthError(err instanceof Error ? err.message : 'Unable to verify admin privileges.');
      } finally {
        setAuthReady(true);
      }
    });

    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!authReady || !user || !isAuthorized) {
      return;
    }

    setDataLoading(true);
    setDataError(null);

    let settingsLoaded = false;
    let residentsLoaded = false;
    let paymentsLoaded = false;

    const markReady = () => {
      if (settingsLoaded && residentsLoaded && paymentsLoaded) {
        setDataLoading(false);
      }
    };

    const handleErr = (err: Error) => {
      setDataError(err.message);
      setDataLoading(false);
    };

    const unsubSettings = subscribeEstateSettings((s) => {
      setSettings(s);
      settingsLoaded = true;
      markReady();
    }, handleErr);

    const unsubResidents = subscribeResidents((list) => {
      setResidents(list);
      residentsLoaded = true;
      markReady();
    }, handleErr);

    const unsubPayments = subscribePayments((list) => {
      setPayments(list);
      paymentsLoaded = true;
      markReady();
    }, handleErr);

    const unsubSubmissions = subscribePaymentSubmissions((list) => {
      setPaymentSubmissions(list);
    }, handleErr);

    const unsubLogs = subscribeAuditLogs((logs) => {
      setAuditLogs(logs);
    }, handleErr);

    const unsubAdmins = subscribeAdmins((adminList, inviteList) => {
      setAdmins(adminList);
      setInvites(inviteList);
    }, handleErr);

    return () => {
      unsubSettings();
      unsubResidents();
      unsubPayments();
      unsubSubmissions();
      unsubLogs();
      unsubAdmins();
    };
  }, [authReady, user, isAuthorized]);

  const approvedResidents = useMemo(
    () => residents.filter(isResidentApproved),
    [residents]
  );

  const pendingResidentsCount = useMemo(
    () => residents.filter((r) => r.approvalStatus === 'pending').length,
    [residents]
  );

  const pendingSubmissionsCount = useMemo(
    () => paymentSubmissions.filter((s) => s.status === 'pending').length,
    [paymentSubmissions]
  );

  const summaries = useMemo(
    () => computeResidentSummaries(approvedResidents, payments, settings),
    [approvedResidents, payments, settings]
  );

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Sign-in was cancelled or failed.'
      );
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const handleNavigate = (section: NavSection) => {
    setActiveSection(section);
    setMobileMenuOpen(false);
  };

  const handleRecordPaymentForResident = (resident: Resident) => {
    setPreselectedResidentId(resident.id);
    setActiveSection('record-payment');
    setMobileMenuOpen(false);
  };

  const handleClearDemoRecords = async () => {
    if (!user || clearingDemo) return;
    setClearingDemo(true);
    try {
      await clearDemoEstateRecords(residents, payments, paymentSubmissions, user);
    } finally {
      setClearingDemo(false);
    }
  };

  if (!authReady || !user || !isAuthorized) {
    return (
      <AuthGate
        loading={!authReady}
        user={user}
        isAuthorized={isAuthorized}
        authError={authError}
        estateName={settings.estateName}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
      />
    );
  }

  const activeNavLabel =
    NAV_ITEMS.find((item) => item.id === activeSection)?.label || 'Dashboard';

  return (
    <div className="min-h-screen bg-[#F9FAF9] text-neutral-900 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r border-neutral-200 sticky top-0 h-screen">
        <div className="px-5 py-5 border-b border-neutral-200 flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-[#0F3D2E] flex items-center justify-center text-[#D4AF37] shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="font-display font-bold text-sm text-neutral-900 truncate">
              {settings.estateName}
            </p>
            <p className="text-xs text-neutral-500 truncate">Estate Dues Portal</p>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            const badgeCount =
              item.id === 'residents'
                ? pendingResidentsCount
                : item.id === 'payment-records'
                ? pendingSubmissionsCount
                : 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#0F3D2E] text-white'
                    : 'text-neutral-700 hover:bg-neutral-100 hover:text-neutral-950'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {badgeCount > 0 && (
                  <span
                    className={`font-mono-num text-xs font-semibold shrink-0 ${
                      active ? 'text-[#E5C158]' : 'text-amber-700'
                    }`}
                  >
                    {badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-neutral-200 space-y-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-neutral-900 truncate">
              {user.displayName || 'Administrator'}
            </p>
            <p className="text-xs text-neutral-500 truncate">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Header */}
      <header className="lg:hidden sticky top-0 z-30 h-14 bg-white border-b border-neutral-200 px-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            className="p-2 -ml-2 text-neutral-700 hover:text-neutral-950 cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-display font-semibold text-sm text-neutral-900 truncate">
            {settings.estateName}
          </span>
        </div>
        <button
          type="button"
          onClick={() => handleNavigate('record-payment')}
          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#0F3D2E] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Pay
        </button>
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[80vw] bg-white h-full flex flex-col border-r border-neutral-200 z-10">
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
              <span className="font-display font-bold text-sm text-neutral-900 truncate">
                {settings.estateName}
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-neutral-500 hover:text-neutral-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-[#0F3D2E] text-white'
                        : 'text-neutral-700 hover:bg-neutral-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-neutral-200 space-y-2">
              <p className="text-xs text-neutral-600 truncate">{user.email}</p>
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-neutral-700 bg-neutral-100 rounded-lg cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Desktop Top Bar */}
        <header className="hidden lg:flex items-center justify-between gap-8 px-8 py-3.5 bg-white border-b border-neutral-200">
          <div className="flex items-center gap-2 text-xs text-neutral-500">
            <span className="font-medium text-neutral-900">{settings.estateName}</span>
            <span aria-hidden="true">/</span>
            <span>{activeNavLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{settings.activePeriod}</span>
          </div>
          <button
            type="button"
            onClick={() => handleNavigate('record-payment')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F3D2E] hover:bg-[#14532D] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Record Payment
          </button>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto">
          {dataError && (
            <div className="mb-6 p-4 text-sm text-red-800 bg-red-50 border border-red-200 rounded-xl">
              {dataError}
            </div>
          )}

          {activeSection === 'dashboard' && (
            <DashboardView
              residents={approvedResidents}
              allResidents={residents}
              payments={payments}
              submissions={paymentSubmissions}
              summaries={summaries}
              settings={settings}
              user={user}
              loading={dataLoading}
              clearingDemo={clearingDemo}
              pendingResidentsCount={pendingResidentsCount}
              pendingSubmissionsCount={pendingSubmissionsCount}
              onNavigate={handleNavigate}
              onReviewPendingSubmissions={() => {
                setFocusApprovalsTrigger((n) => n + 1);
                handleNavigate('payment-records');
              }}
              onSelectReceipt={setActiveReceipt}
              onViewTransferReceipt={setActiveTransferReceipt}
              onClearDemoRecords={handleClearDemoRecords}
            />
          )}

          {activeSection === 'residents' && (
            <ResidentsView
              residents={residents}
              payments={payments}
              summaries={summaries}
              settings={settings}
              user={user}
              onRecordPaymentForResident={handleRecordPaymentForResident}
              onViewReceipt={setActiveReceipt}
            />
          )}

          {activeSection === 'record-payment' && (
            <RecordPaymentView
              residents={approvedResidents}
              payments={payments}
              summaries={summaries}
              settings={settings}
              user={user}
              preselectedResidentId={preselectedResidentId}
              onClearPreselected={() => setPreselectedResidentId(null)}
              onPaymentRecorded={(payment) => setActiveReceipt(payment)}
              onNavigate={handleNavigate}
            />
          )}

          {activeSection === 'payment-records' && (
            <PaymentRecordsView
              residents={approvedResidents}
              payments={payments}
              submissions={paymentSubmissions}
              settings={settings}
              user={user}
              focusApprovalsTrigger={focusApprovalsTrigger}
              onViewReceipt={setActiveReceipt}
              onViewTransferReceipt={setActiveTransferReceipt}
            />
          )}

          {activeSection === 'outstanding-dues' && (
            <OutstandingDuesView
              summaries={summaries}
              settings={settings}
              onRecordPaymentForResident={handleRecordPaymentForResident}
            />
          )}

          {activeSection === 'reports' && (
            <ReportsView
              residents={approvedResidents}
              payments={payments}
              summaries={summaries}
              settings={settings}
            />
          )}

          {activeSection === 'settings' && (
            <SettingsView
              settings={settings}
              residents={residents}
              payments={payments}
              submissions={paymentSubmissions}
              auditLogs={auditLogs}
              admins={admins}
              invites={invites}
              user={user}
              clearingDemo={clearingDemo}
              onClearDemoRecords={handleClearDemoRecords}
            />
          )}
        </main>
      </div>

      {/* Global Printable / PDF Receipt Modal */}
      <ReceiptModal
        payment={activeReceipt}
        settings={settings}
        onClose={() => setActiveReceipt(null)}
      />

      {/* Global Resident Uploaded Transfer Receipt Modal */}
      <TransferReceiptModal
        target={activeTransferReceipt}
        onClose={() => setActiveTransferReceipt(null)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <EstateDuesApp />
    </ErrorBoundary>
  );
}
