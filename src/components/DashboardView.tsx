import { ArrowRight, Plus, Users, Receipt, Database } from 'lucide-react';
import type {
  EstateSettings,
  NavSection,
  PaymentRecord,
  Resident,
  ResidentDuesSummary,
} from '../types/estate';
import { formatDateDisplay, formatNaira } from '../lib/formatters';

interface DashboardViewProps {
  residents: Resident[];
  payments: PaymentRecord[];
  summaries: ResidentDuesSummary[];
  settings: EstateSettings;
  loading: boolean;
  seeding: boolean;
  onNavigate: (section: NavSection) => void;
  onSelectReceipt: (payment: PaymentRecord) => void;
  onSeedSampleData: () => void;
}

export function DashboardView({
  residents,
  payments,
  summaries,
  settings,
  loading,
  seeding,
  onNavigate,
  onSelectReceipt,
  onSeedSampleData,
}: DashboardViewProps) {
  const periodPayments = payments.filter((p) => p.paymentPeriod === settings.activePeriod);

  const totalSecurityCollected = periodPayments
    .filter((p) => p.category === 'Security Dues')
    .reduce((sum, p) => sum + p.amount, 0);

  const totalDevelopmentCollected = periodPayments
    .filter((p) => p.category === 'Development Fee')
    .reduce((sum, p) => sum + p.amount, 0);

  const totalRoadLevyCollected = periodPayments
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

  const recentPayments = payments.slice(0, 6);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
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
          {residents.length === 0 && (
            <button
              type="button"
              disabled={seeding}
              onClick={onSeedSampleData}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#0F3D2E] bg-white border border-[#0F3D2E]/30 hover:bg-[#F6F9F7] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Database className="w-4 h-4" />
              {seeding ? 'Loading Sample Data...' : 'Load Sample Data'}
            </button>
          )}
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

      {/* 6 Primary KPI Metrics */}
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
                      <button
                        type="button"
                        onClick={() => onSelectReceipt(p)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#0F3D2E] hover:underline cursor-pointer"
                      >
                        <Receipt className="w-3.5 h-3.5" />
                        Receipt
                      </button>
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
