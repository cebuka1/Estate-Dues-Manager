import { useState } from 'react';
import { CheckCircle2, Plus, Search } from 'lucide-react';
import type { EstateSettings, Resident, ResidentDuesSummary } from '../types/estate';
import { formatNaira } from '../lib/formatters';

interface OutstandingDuesViewProps {
  summaries: ResidentDuesSummary[];
  settings: EstateSettings;
  onRecordPaymentForResident: (resident: Resident) => void;
}

export function OutstandingDuesView({
  summaries,
  settings,
  onRecordPaymentForResident,
}: OutstandingDuesViewProps) {
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Partially Paid' | 'Outstanding'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const owingSummaries = summaries.filter((s) => s.totalBalance > 0);
  const filteredOwing = owingSummaries.filter((s) => {
    if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      return (
        s.resident.fullName.toLowerCase().includes(q) ||
        s.resident.houseNumber.toLowerCase().includes(q) ||
        s.resident.blockStreet.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const totalSecurityOwing = owingSummaries.reduce((sum, s) => sum + s.securityBalance, 0);
  const totalDevelopmentOwing = owingSummaries.reduce((sum, s) => sum + s.developmentBalance, 0);
  const totalRoadLevyOwing = owingSummaries.reduce((sum, s) => sum + s.roadLevyBalance, 0);
  const totalCombinedOwing = totalSecurityOwing + totalDevelopmentOwing + totalRoadLevyOwing;

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-neutral-200">
        <h1 className="text-2xl font-bold text-neutral-900 tracking-tight">Outstanding Dues</h1>
        <p className="text-sm text-neutral-600 mt-0.5">
          Residents with unpaid or partially paid balances for {settings.activePeriod}.
        </p>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-1">
          <p className="text-xs text-neutral-500 font-medium">Total Outstanding Balance</p>
          <p className="text-2xl font-bold text-amber-700 font-mono-num">
            {formatNaira(totalCombinedOwing)}
          </p>
          <p className="text-xs text-neutral-500">
            Across {owingSummaries.length} owing households
          </p>
        </div>

        <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-1">
          <p className="text-xs text-neutral-500 font-medium">Security Dues Shortfall</p>
          <p className="text-2xl font-bold text-neutral-900 font-mono-num">
            {formatNaira(totalSecurityOwing)}
          </p>
          <p className="text-xs text-neutral-500 font-mono-num">
            Target: {formatNaira(settings.securityDuesTarget)} / resident
          </p>
        </div>

        <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-1">
          <p className="text-xs text-neutral-500 font-medium">Development Fee Shortfall</p>
          <p className="text-2xl font-bold text-neutral-900 font-mono-num">
            {formatNaira(totalDevelopmentOwing)}
          </p>
          <p className="text-xs text-neutral-500 font-mono-num">
            Target: {formatNaira(settings.developmentFeeTarget)} / resident
          </p>
        </div>

        <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-1">
          <p className="text-xs text-neutral-500 font-medium">Road Levy Shortfall</p>
          <p className="text-2xl font-bold text-neutral-900 font-mono-num">
            {formatNaira(totalRoadLevyOwing)}
          </p>
          <p className="text-xs text-neutral-500 font-mono-num">
            Target: {formatNaira(settings.roadLevyTarget)} / resident
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative max-w-sm w-full">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by resident, house #, or street..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-neutral-300 rounded-lg focus:outline-none focus:border-[#0F3D2E]"
          />
        </div>

        <div className="inline-flex items-center p-1 bg-neutral-100 rounded-lg self-start">
          {(['ALL', 'Partially Paid', 'Outstanding'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === status
                  ? 'bg-white text-neutral-900 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              {status === 'ALL' ? 'All Owing' : status}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      {filteredOwing.length === 0 ? (
        <div className="bg-white border border-neutral-200 rounded-xl p-10 text-center space-y-2">
          <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
          <p className="text-sm font-medium text-neutral-900">
            {owingSummaries.length === 0
              ? 'All registered residents have cleared their dues!'
              : 'No owing residents match your filter.'}
          </p>
        </div>
      ) : (
        <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-medium text-neutral-500">
                  <th className="py-3 px-4">Resident</th>
                  <th className="py-3 px-4">Phone</th>
                  <th className="py-3 px-4 text-right">Security Owing</th>
                  <th className="py-3 px-4 text-right">Development Owing</th>
                  <th className="py-3 px-4 text-right">Road Levy Owing</th>
                  <th className="py-3 px-4 text-right">Total Owing</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-sm">
                {filteredOwing.map((row) => (
                  <tr key={row.resident.id} className="hover:bg-neutral-50/70">
                    <td className="py-3 px-4">
                      <p className="font-medium text-neutral-900">{row.resident.fullName}</p>
                      <p className="text-xs text-neutral-500">
                        {row.resident.houseNumber} · {row.resident.blockStreet}
                      </p>
                    </td>
                    <td className="py-3 px-4 font-mono-num text-xs text-neutral-600 whitespace-nowrap">
                      {row.resident.phone}
                    </td>
                    <td className="py-3 px-4 font-mono-num text-right text-neutral-800 whitespace-nowrap">
                      {formatNaira(row.securityBalance)}
                    </td>
                    <td className="py-3 px-4 font-mono-num text-right text-neutral-800 whitespace-nowrap">
                      {formatNaira(row.developmentBalance)}
                    </td>
                    <td className="py-3 px-4 font-mono-num text-right text-neutral-800 whitespace-nowrap">
                      {formatNaira(row.roadLevyBalance)}
                    </td>
                    <td className="py-3 px-4 font-mono-num text-right font-semibold text-amber-800 whitespace-nowrap">
                      {formatNaira(row.totalBalance)}
                    </td>
                    <td
                      className={`py-3 px-4 text-xs font-semibold whitespace-nowrap ${
                        row.status === 'Partially Paid' ? 'text-amber-700' : 'text-red-700'
                      }`}
                    >
                      {row.status}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onRecordPaymentForResident(row.resident)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#0F3D2E] hover:bg-[#14532D] rounded-lg transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Record Payment
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
