import { useMemo, useState } from 'react';
import { ArrowRight, Check, FileImage, Plus, Receipt, Trash2, Users } from 'lucide-react';
import type {
  EstateSettings,
  NavSection,
  PaymentRecord,
  PaymentSubmission,
  Resident,
  ResidentDuesSummary,
} from '../types/estate';
import type { User } from '../lib/firebase';
import { approvePaymentSubmission, identifyDemoRecords } from '../lib/estateService';
import { formatDateDisplay, formatNaira, splitPaymentPeriods } from '../lib/formatters';
import type { TransferReceiptTarget } from './TransferReceiptModal';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function extractYearFromPeriod(period: string | undefined): number | null {
  if (!period) return null;
  const match = period.match(/\b(20\d{2})\b/);
  return match ? Number(match[1]) : null;
}

function parseMonthYear(period: string | undefined): { monthIdx: number; year: number } | null {
  if (!period) return null;
  const match = period.trim().match(/^([A-Za-z]+)\s+(20\d{2})$/);
  if (!match) return null;
  const monthIdx = MONTHS.findIndex((m) => m.toLowerCase() === match[1].toLowerCase());
  if (monthIdx === -1) return null;
  return { monthIdx, year: Number(match[2]) };
}

interface DashboardViewProps {
  residents: Resident[];
  allResidents?: Resident[];
  payments: PaymentRecord[];
  submissions?: PaymentSubmission[];
  summaries: ResidentDuesSummary[];
  settings: EstateSettings;
  user?: User;
  loading: boolean;
  clearingDemo?: boolean;
  pendingResidentsCount?: number;
  pendingSubmissionsCount?: number;
  onNavigate: (section: NavSection) => void;
  onReviewPendingSubmissions?: () => void;
  onSelectReceipt: (payment: PaymentRecord) => void;
  onViewTransferReceipt?: (target: TransferReceiptTarget) => void;
  onClearDemoRecords?: () => Promise<void> | void;
}

export function DashboardView({
  residents,
  allResidents,
  payments,
  submissions = [],
  summaries,
  settings,
  user,
  loading,
  clearingDemo = false,
  pendingResidentsCount = 0,
  pendingSubmissionsCount = 0,
  onNavigate,
  onReviewPendingSubmissions,
  onSelectReceipt,
  onViewTransferReceipt,
  onClearDemoRecords,
}: DashboardViewProps) {
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [approvalDashError, setApprovalDashError] = useState<string | null>(null);
  const [confirmClearDemo, setConfirmClearDemo] = useState(false);
  const [clearDemoError, setClearDemoError] = useState<string | null>(null);

  const demoMatch = useMemo(
    () => identifyDemoRecords(allResidents ?? residents, payments, submissions),
    [allResidents, residents, payments, submissions]
  );
  const hasDemoRecords =
    demoMatch.demoResidents.length > 0 ||
    demoMatch.demoPayments.length > 0 ||
    demoMatch.demoSubmissions.length > 0;
  const securityPayments = useMemo(
    () => payments.filter((p) => p.category === 'Security Dues'),
    [payments]
  );

  const totalSecurityCollected = securityPayments.reduce((sum, p) => sum + p.amount, 0);

  const totalDevelopmentCollected = payments
    .filter((p) => p.category === 'Development Fee')
    .reduce((sum, p) => sum + p.amount, 0);

  const totalRoadLevyCollected = payments
    .filter((p) => p.category === 'Road Levy')
    .reduce((sum, p) => sum + p.amount, 0);

  const totalOutstanding = summaries.reduce((sum, s) => sum + s.totalBalance, 0);
  const paidResidentsCount = summaries.filter((s) => s.status === 'Paid').length;
  const yetToPayCount = summaries.filter((s) => s.status !== 'Paid').length;

  const expectedSecurityTotal = residents.length * (settings.securityDuesTarget || 0);
  const expectedDevelopmentTotal = residents.length * (settings.developmentFeeTarget || 0);
  const expectedRoadLevyTotal = residents.length * (settings.roadLevyTarget || 0);

  const secProgress =
    expectedSecurityTotal > 0
      ? Math.min(100, Math.round((totalSecurityCollected / expectedSecurityTotal) * 100))
      : 0;
  const devProgress =
    expectedDevelopmentTotal > 0
      ? Math.min(100, Math.round((totalDevelopmentCollected / expectedDevelopmentTotal) * 100))
      : 0;
  const roadProgress =
    expectedRoadLevyTotal > 0
      ? Math.min(100, Math.round((totalRoadLevyCollected / expectedRoadLevyTotal) * 100))
      : 0;

  // Expand each Security Dues payment into period slices so multi-month payments
  // (e.g. "January 2027, February 2027, March 2027") split accurately across months/years.
  const securityPeriodSlices = useMemo(() => {
    const slices: Array<{
      residentId: string;
      period: string;
      amount: number;
      paymentDate: string;
    }> = [];
    for (const p of securityPayments) {
      const parts = splitPaymentPeriods(p.paymentPeriod);
      if (parts.length <= 1) {
        slices.push({
          residentId: p.residentId,
          period: parts[0] || p.paymentPeriod,
          amount: p.amount,
          paymentDate: p.paymentDate,
        });
      } else {
        const share = p.amount / parts.length;
        for (const part of parts) {
          slices.push({
            residentId: p.residentId,
            period: part,
            amount: share,
            paymentDate: p.paymentDate,
          });
        }
      }
    }
    return slices;
  }, [securityPayments]);

  const availableYears = useMemo(() => {
    const yearSet = new Set<number>([2027, 2028]);
    const activeYr = extractYearFromPeriod(settings.activePeriod);
    if (activeYr && activeYr >= 2027) yearSet.add(activeYr);
    for (const s of securityPeriodSlices) {
      const periodYr = extractYearFromPeriod(s.period);
      if (periodYr && periodYr >= 2027) {
        yearSet.add(periodYr);
      } else if (periodYr === null) {
        const dateYr = Number(s.paymentDate?.slice(0, 4));
        if (dateYr >= 2027) yearSet.add(dateYr);
      }
    }
    return Array.from(yearSet).sort((a, b) => a - b);
  }, [securityPeriodSlices, settings.activePeriod]);

  const defaultYear = useMemo(() => {
    const activeYr = extractYearFromPeriod(settings.activePeriod);
    if (activeYr && activeYr >= 2027) return activeYr;
    const latestWithPayment = securityPeriodSlices
      .map((s) => extractYearFromPeriod(s.period) ?? Number(s.paymentDate?.slice(0, 4)))
      .find((y) => Number.isFinite(y) && y >= 2027);
    return latestWithPayment || 2027;
  }, [securityPeriodSlices, settings.activePeriod]);

  const [selectedSecurityYear, setSelectedSecurityYear] = useState<number>(defaultYear);

  const availableMonthsForYear = useMemo(() => {
    const base = MONTHS.map((m) => `${m} ${selectedSecurityYear}`);
    const extraSet = new Set<string>();
    for (const s of securityPeriodSlices) {
      const parsed = parseMonthYear(s.period);
      if (parsed && parsed.year === selectedSecurityYear) {
        const canonical = `${MONTHS[parsed.monthIdx]} ${parsed.year}`;
        if (!base.includes(canonical)) extraSet.add(canonical);
      }
    }
    return [...base, ...Array.from(extraSet)];
  }, [selectedSecurityYear, securityPeriodSlices]);

  const defaultMonth = useMemo(() => {
    const now = new Date();
    const currentMonthLabel = `${MONTHS[now.getMonth()]} ${now.getFullYear()}`;
    const hasCurrentMonthPayment = securityPeriodSlices.some(
      (s) => s.period.trim().toLowerCase() === currentMonthLabel.toLowerCase()
    );
    if (hasCurrentMonthPayment && now.getFullYear() === selectedSecurityYear) {
      return currentMonthLabel;
    }

    const latestMonthInYear = securityPeriodSlices.find((s) => {
      const parsed = parseMonthYear(s.period);
      return parsed && parsed.year === selectedSecurityYear;
    });
    if (latestMonthInYear) {
      const parsed = parseMonthYear(latestMonthInYear.period)!;
      return `${MONTHS[parsed.monthIdx]} ${parsed.year}`;
    }

    return `January ${selectedSecurityYear}`;
  }, [securityPeriodSlices, selectedSecurityYear]);

  const [selectedSecurityMonth, setSelectedSecurityMonth] = useState<string>(defaultMonth);

  const activeMonth = availableMonthsForYear.includes(selectedSecurityMonth)
    ? selectedSecurityMonth
    : defaultMonth;

  const monthlySecuritySlices = useMemo(() => {
    return securityPeriodSlices.filter(
      (s) => s.period.trim().toLowerCase() === activeMonth.toLowerCase()
    );
  }, [securityPeriodSlices, activeMonth]);

  const monthlySecurityTotal = monthlySecuritySlices.reduce((sum, s) => sum + s.amount, 0);
  const monthlySecurityResidentsCount = new Set(
    monthlySecuritySlices.map((s) => s.residentId)
  ).size;

  const fullYearSecuritySlices = useMemo(() => {
    return securityPeriodSlices.filter((s) => {
      const periodYr = extractYearFromPeriod(s.period);
      if (periodYr !== null) {
        return periodYr === selectedSecurityYear;
      }
      return s.paymentDate?.startsWith(String(selectedSecurityYear));
    });
  }, [securityPeriodSlices, selectedSecurityYear]);

  const fullYearSecurityTotal = fullYearSecuritySlices.reduce((sum, s) => sum + s.amount, 0);
  const fullYearSecurityResidentsCount = new Set(
    fullYearSecuritySlices.map((s) => s.residentId)
  ).size;

  const monthlyTotalsForSelectedYear = useMemo(() => {
    return MONTHS.map((monthName) => {
      const label = `${monthName} ${selectedSecurityYear}`;
      const matching = fullYearSecuritySlices.filter(
        (s) => s.period.trim().toLowerCase() === label.toLowerCase()
      );
      return {
        label,
        shortLabel: monthName.slice(0, 3),
        amount: matching.reduce((sum, s) => sum + s.amount, 0),
        residentCount: new Set(matching.map((s) => s.residentId)).size,
      };
    });
  }, [fullYearSecuritySlices, selectedSecurityYear]);

  const recentPayments = payments.slice(0, 6);

  const dashboardTransferFeed = useMemo(() => {
    return submissions
      .filter((s) => s.status === 'pending' || Boolean(s.transferReceiptId))
      .slice(0, 8);
  }, [submissions]);

  const handleQuickApprove = async (sub: PaymentSubmission) => {
    if (!user) return;
    setApprovalDashError(null);
    setApprovingId(sub.id);
    try {
      await approvePaymentSubmission(sub, settings, payments, user);
    } catch (err) {
      setApprovalDashError(
        err instanceof Error ? err.message : 'Unable to approve payment submission.'
      );
    } finally {
      setApprovingId(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 9 }).map((_, idx) => (
            <div key={idx} className="h-28 bg-neutral-100 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-64 bg-neutral-100 rounded-xl animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header Context & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-neutral-200">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 tracking-tight">
            Collection Overview
          </h1>
          <p className="text-sm text-neutral-600 mt-0.5">
            {settings.estateName} · Period: <span className="font-medium text-neutral-900">{settings.activePeriod}</span>
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('record-payment')}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F3D2E] hover:bg-[#14532D] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Record Payment
          </button>
        </div>
      </div>

      {/* Demo Records Cleanup Banner */}
      {hasDemoRecords && onClearDemoRecords && (
        <section
          aria-label="Demo records cleanup"
          className="bg-red-50/70 border border-red-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="space-y-1">
            <p className="text-sm font-semibold text-neutral-900">
              Demo Records Detected ({demoMatch.demoResidents.length} sample{' '}
              {demoMatch.demoResidents.length === 1 ? 'resident' : 'residents'},{' '}
              {demoMatch.demoPayments.length} sample{' '}
              {demoMatch.demoPayments.length === 1 ? 'payment' : 'payments'})
            </p>
            <p className="text-xs text-neutral-700">
              Remove all seeded sample residents and payments from your live {settings.estateName} database without affecting real resident registrations.
            </p>
            {clearDemoError && (
              <p className="text-xs text-red-700 font-medium">{clearDemoError}</p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!confirmClearDemo ? (
              <button
                type="button"
                disabled={clearingDemo}
                onClick={() => {
                  setClearDemoError(null);
                  setConfirmClearDemo(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear All Demo Records
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={clearingDemo}
                  onClick={async () => {
                    setClearDemoError(null);
                    try {
                      await onClearDemoRecords();
                      setConfirmClearDemo(false);
                    } catch (err) {
                      setClearDemoError(
                        err instanceof Error
                          ? err.message
                          : 'Unable to clear demo records.'
                      );
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {clearingDemo ? 'Clearing Demo Records...' : 'Confirm Delete Demo Records'}
                </button>
                <button
                  type="button"
                  disabled={clearingDemo}
                  onClick={() => setConfirmClearDemo(false)}
                  className="px-3 py-2 text-xs font-medium text-neutral-700 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Cancel
                </button>
              </>
            )}
          </div>
        </section>
      )}

      {/* Pending Admin Approvals Strip */}
      {(pendingResidentsCount > 0 || pendingSubmissionsCount > 0) && (
        <section
          aria-label="Pending administrator approvals"
          className="bg-amber-50/70 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div>
            <p className="text-sm font-semibold text-neutral-900">
              Pending Administrator Approvals
            </p>
            <p className="text-xs text-neutral-700 mt-0.5">
              {pendingResidentsCount > 0
                ? `${pendingResidentsCount} resident ${pendingResidentsCount === 1 ? 'registration' : 'registrations'}`
                : ''}
              {pendingResidentsCount > 0 && pendingSubmissionsCount > 0 ? ' and ' : ''}
              {pendingSubmissionsCount > 0
                ? `${pendingSubmissionsCount} resident payment ${pendingSubmissionsCount === 1 ? 'submission' : 'submissions'}`
                : ''}{' '}
              awaiting review.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {pendingResidentsCount > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('residents')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F3D2E] hover:bg-[#14532D] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Review Registrations ({pendingResidentsCount})
              </button>
            )}
            {pendingSubmissionsCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  onReviewPendingSubmissions
                    ? onReviewPendingSubmissions()
                    : onNavigate('payment-records')
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-amber-950 bg-white border border-amber-300 hover:bg-amber-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Review Payments ({pendingSubmissionsCount})
              </button>
            )}
          </div>
        </section>
      )}

      {/* Primary KPI Metrics (9 cards = 3 balanced rows of 3) */}
      <section aria-label="Estate collection summary" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-2">
          <p className="text-sm text-neutral-500 font-medium">Registered Residents</p>
          <p className="text-3xl font-bold text-neutral-900 font-mono-num">{residents.length}</p>
          <button
            type="button"
            onClick={() => onNavigate('residents')}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#0F3D2E] hover:underline cursor-pointer"
          >
            Manage directory
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-2">
          <p className="text-sm text-neutral-500 font-medium">Security Dues Collected</p>
          <p className="text-3xl font-bold text-[#0F3D2E] font-mono-num">
            {formatNaira(totalSecurityCollected)}
          </p>
          <p className="text-xs text-neutral-500 font-mono-num">
            Target: {formatNaira(expectedSecurityTotal)} ({secProgress}%)
          </p>
        </div>

        <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-2">
          <p className="text-sm text-neutral-500 font-medium">Development Fees Collected</p>
          <p className="text-3xl font-bold text-[#0F3D2E] font-mono-num">
            {formatNaira(totalDevelopmentCollected)}
          </p>
          <p className="text-xs text-neutral-500 font-mono-num">
            Target: {formatNaira(expectedDevelopmentTotal)} ({devProgress}%)
          </p>
        </div>

        <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-2">
          <p className="text-sm text-neutral-500 font-medium">Road Levy Collected</p>
          <p className="text-3xl font-bold text-[#0F3D2E] font-mono-num">
            {formatNaira(totalRoadLevyCollected)}
          </p>
          <p className="text-xs text-neutral-500 font-mono-num">
            Target: {formatNaira(expectedRoadLevyTotal)} ({roadProgress}%)
          </p>
        </div>

        <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-neutral-500 font-medium">Security Dues · Monthly</p>
            <select
              value={activeMonth}
              onChange={(e) => setSelectedSecurityMonth(e.target.value)}
              aria-label="Select security dues month"
              className="px-2 py-1 text-xs font-medium text-neutral-800 bg-neutral-50 border border-neutral-200 rounded-md focus:outline-none focus:border-[#0F3D2E]"
            >
              {availableMonthsForYear.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <p className="text-3xl font-bold text-[#0F3D2E] font-mono-num">
            {formatNaira(monthlySecurityTotal)}
          </p>
          <p className="text-xs text-neutral-500">
            {monthlySecurityResidentsCount} of {residents.length} residents paid for {activeMonth}
          </p>
        </div>

        <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-neutral-500 font-medium">Security Dues · Full Year</p>
            <select
              value={selectedSecurityYear}
              onChange={(e) => {
                const yr = Number(e.target.value);
                setSelectedSecurityYear(yr);
                setSelectedSecurityMonth(`January ${yr}`);
              }}
              aria-label="Select security dues year"
              className="px-2 py-1 text-xs font-medium text-neutral-800 bg-neutral-50 border border-neutral-200 rounded-md focus:outline-none focus:border-[#0F3D2E]"
            >
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          </div>
          <p className="text-3xl font-bold text-[#0F3D2E] font-mono-num">
            {formatNaira(fullYearSecurityTotal)}
          </p>
          <p className="text-xs text-neutral-500">
            {fullYearSecurityResidentsCount} of {residents.length} residents paid in {selectedSecurityYear}
          </p>
        </div>

        <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-2">
          <p className="text-sm text-neutral-500 font-medium">Total Outstanding Payments</p>
          <p className="text-3xl font-bold text-amber-700 font-mono-num">
            {formatNaira(totalOutstanding)}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('outstanding-dues')}
            className="inline-flex items-center gap-1 text-xs font-medium text-amber-800 hover:underline cursor-pointer"
          >
            Review owing residents
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-2">
          <p className="text-sm text-neutral-500 font-medium">Residents Fully Paid</p>
          <p className="text-3xl font-bold text-emerald-700 font-mono-num">{paidResidentsCount}</p>
          <p className="text-xs text-neutral-500">
            Cleared Security, Development & Road Levy
          </p>
        </div>

        <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-2">
          <p className="text-sm text-neutral-500 font-medium">Residents Yet to Pay</p>
          <p className="text-3xl font-bold text-neutral-900 font-mono-num">{yetToPayCount}</p>
          <p className="text-xs text-neutral-500">
            Includes partially paid & outstanding accounts
          </p>
        </div>
      </section>

      {/* Security Dues Monthly & Full Year Breakdown */}
      <section className="bg-white border border-neutral-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-neutral-900">
              Security Dues · {selectedSecurityYear} Monthly & Full Year Breakdown
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Click any month to inspect its collection total in the monthly summary card above.
            </p>
          </div>
          <div className="text-left sm:text-right">
            <p className="text-xs text-neutral-500">Full Year ({selectedSecurityYear}) Total</p>
            <p className="text-lg font-bold font-mono-num text-[#0F3D2E]">
              {formatNaira(fullYearSecurityTotal)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
          {monthlyTotalsForSelectedYear.map((m) => {
            const isSelected = m.label.toLowerCase() === activeMonth.toLowerCase();
            return (
              <button
                key={m.label}
                type="button"
                onClick={() => setSelectedSecurityMonth(m.label)}
                className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-[#0F3D2E] bg-[#F6F9F7]'
                    : 'border-neutral-200 bg-white hover:bg-neutral-50'
                }`}
              >
                <p className="text-xs font-medium text-neutral-500">
                  {m.shortLabel} {selectedSecurityYear}
                </p>
                <p
                  className={`text-sm font-bold font-mono-num mt-0.5 ${
                    m.amount > 0 ? 'text-[#0F3D2E]' : 'text-neutral-400'
                  }`}
                >
                  {formatNaira(m.amount)}
                </p>
                <p className="text-[11px] text-neutral-500 mt-0.5">
                  {m.residentCount} {m.residentCount === 1 ? 'resident' : 'residents'}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Collection Progress Breakdown */}
      <section className="bg-white border border-neutral-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <h2 className="text-base font-semibold text-neutral-900">
            Dues Collection Progress ({settings.activePeriod})
          </h2>
          <p className="text-xs text-neutral-500 font-mono-num">
            Total Collected: {formatNaira(totalSecurityCollected + totalDevelopmentCollected + totalRoadLevyCollected)}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium text-neutral-800">Estate Security Dues</span>
              <span className="font-mono-num text-neutral-600">
                {formatNaira(totalSecurityCollected)} / {formatNaira(expectedSecurityTotal)}
              </span>
            </div>
            <div className="w-full h-2.5 bg-neutral-100 rounded-sm overflow-hidden">
              <div
                className="h-full bg-[#0F3D2E] transition-all duration-300"
                style={{ width: `${secProgress}%` }}
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium text-neutral-800">Estate Development Fees</span>
              <span className="font-mono-num text-neutral-600">
                {formatNaira(totalDevelopmentCollected)} / {formatNaira(expectedDevelopmentTotal)}
              </span>
            </div>
            <div className="w-full h-2.5 bg-neutral-100 rounded-sm overflow-hidden">
              <div
                className="h-full bg-[#B48A3E] transition-all duration-300"
                style={{ width: `${devProgress}%` }}
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium text-neutral-800">Estate Road Levy</span>
              <span className="font-mono-num text-neutral-600">
                {formatNaira(totalRoadLevyCollected)} / {formatNaira(expectedRoadLevyTotal)}
              </span>
            </div>
            <div className="w-full h-2.5 bg-neutral-100 rounded-sm overflow-hidden">
              <div
                className="h-full bg-[#1E6B52] transition-all duration-300"
                style={{ width: `${roadProgress}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Resident Uploaded Transfer Receipts & Submissions */}
      {dashboardTransferFeed.length > 0 && (
        <section className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-neutral-900">
                Resident Uploaded Transfer Receipts &amp; Submissions
              </h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Inspect bank transfer proofs uploaded by residents and approve verified payments directly.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onReviewPendingSubmissions
                  ? onReviewPendingSubmissions()
                  : onNavigate('payment-records')
              }
              className="inline-flex items-center gap-1 text-xs font-medium text-[#0F3D2E] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Approval Queue
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {approvalDashError && (
            <div className="mx-6 mt-4 p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {approvalDashError}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-medium text-neutral-500">
                  <th className="py-3 px-4">Resident</th>
                  <th className="py-3 px-4">Category &amp; Period</th>
                  <th className="py-3 px-4">Date &amp; Method</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Transfer Receipt &amp; Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-sm">
                {dashboardTransferFeed.map((s) => (
                  <tr key={s.id} className="hover:bg-neutral-50/70">
                    <td className="py-3 px-4">
                      <p className="font-medium text-neutral-900">{s.residentName}</p>
                      <p className="text-xs text-neutral-500">
                        {s.houseNumber} · {s.blockStreet}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <p className="font-medium text-neutral-800">{s.category}</p>
                      <p className="text-neutral-600">{s.paymentPeriod}</p>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <p className="font-mono-num text-neutral-700">
                        {formatDateDisplay(s.paymentDate)}
                      </p>
                      <p className="text-neutral-500">
                        {s.paymentMethod}
                        {s.transactionRef ? ` · ${s.transactionRef}` : ''}
                      </p>
                    </td>
                    <td className="py-3 px-4 font-mono-num font-semibold text-[#0F3D2E] text-right whitespace-nowrap">
                      {formatNaira(s.amount)}
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold whitespace-nowrap">
                      <span
                        className={
                          s.status === 'approved'
                            ? 'text-emerald-700'
                            : s.status === 'rejected'
                            ? 'text-red-700'
                            : 'text-amber-700'
                        }
                      >
                        {s.status === 'approved'
                          ? 'Approved'
                          : s.status === 'rejected'
                          ? 'Declined'
                          : 'Pending Approval'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2.5">
                        {s.transferReceiptId && onViewTransferReceipt ? (
                          <button
                            type="button"
                            onClick={() =>
                              onViewTransferReceipt({
                                receiptId: s.transferReceiptId!,
                                fileName: s.transferReceiptName,
                                residentName: s.residentName,
                                houseNumber: s.houseNumber,
                                amount: s.amount,
                                category: s.category,
                                paymentPeriod: s.paymentPeriod,
                                paymentDate: s.paymentDate,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#0F3D2E] bg-[#F6F9F7] border border-[#0F3D2E]/30 hover:bg-emerald-50 rounded-lg cursor-pointer"
                          >
                            <FileImage className="w-3.5 h-3.5" />
                            View Receipt
                          </button>
                        ) : (
                          <span className="text-xs text-neutral-400">No file attached</span>
                        )}
                        {s.status === 'pending' && user && (
                          <button
                            type="button"
                            disabled={approvingId === s.id}
                            onClick={() => handleQuickApprove(s)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-[#0F3D2E] hover:bg-[#14532D] rounded-lg disabled:opacity-50 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            {approvingId === s.id ? 'Approving...' : 'Approve'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Recent Payments Ledger */}
      <section className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-neutral-900">Recent Payments</h2>
          <button
            type="button"
            onClick={() => onNavigate('payment-records')}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#0F3D2E] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            View all records
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {recentPayments.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <Users className="w-8 h-8 text-neutral-300 mx-auto" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-neutral-900">No payments recorded yet</p>
              <p className="text-xs text-neutral-500">
                Register residents and record their Security Dues or Development Fee payments to see live figures here.
              </p>
            </div>
            <div className="pt-2 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('residents')}
                className="px-4 py-2 text-xs font-medium text-neutral-800 bg-neutral-100 hover:bg-neutral-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                Register Resident
              </button>
              <button
                type="button"
                onClick={() => onNavigate('record-payment')}
                className="px-4 py-2 text-xs font-medium text-white bg-[#0F3D2E] hover:bg-[#14532D] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                Record First Payment
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-medium text-neutral-500">
                  <th className="py-3 px-4">Receipt</th>
                  <th className="py-3 px-4">Resident</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Method</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-sm">
                {recentPayments.map((p) => (
                  <tr key={p.id} className="hover:bg-neutral-50/70 transition-colors">
                    <td className="py-3 px-4 font-mono-num text-xs font-medium text-neutral-700 whitespace-nowrap">
                      {p.receiptNumber}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-neutral-900">{p.residentName}</p>
                      <p className="text-xs text-neutral-500">{p.houseNumber} · {p.blockStreet}</p>
                    </td>
                    <td className="py-3 px-4 text-neutral-700 whitespace-nowrap">{p.category}</td>
                    <td className="py-3 px-4 font-mono-num text-xs text-neutral-600 whitespace-nowrap">
                      {formatDateDisplay(p.paymentDate)}
                    </td>
                    <td className="py-3 px-4 text-neutral-600 whitespace-nowrap">{p.paymentMethod}</td>
                    <td className="py-3 px-4 font-mono-num font-semibold text-[#0F3D2E] text-right whitespace-nowrap">
                      {formatNaira(p.amount)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-3">
                        {p.transferReceiptId && onViewTransferReceipt && (
                          <button
                            type="button"
                            onClick={() =>
                              onViewTransferReceipt({
                                receiptId: p.transferReceiptId!,
                                fileName: p.transferReceiptName,
                                residentName: p.residentName,
                                houseNumber: p.houseNumber,
                                amount: p.amount,
                                category: p.category,
                                paymentPeriod: p.paymentPeriod,
                                paymentDate: p.paymentDate,
                              })
                            }
                            className="inline-flex items-center gap-1 text-xs font-medium text-neutral-700 hover:text-[#0F3D2E] hover:underline cursor-pointer"
                          >
                            <FileImage className="w-3.5 h-3.5" />
                            Transfer Proof
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onSelectReceipt(p)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#0F3D2E] hover:underline cursor-pointer"
                        >
                          <Receipt className="w-3.5 h-3.5" />
                          Receipt
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
