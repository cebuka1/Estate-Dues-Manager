import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Search, UserPlus } from 'lucide-react';
import type {
  EstateSettings,
  NavSection,
  PaymentCategory,
  PaymentMethod,
  PaymentRecord,
  Resident,
  ResidentDuesSummary,
} from '../types/estate';
import type { User } from '../lib/firebase';
import {
  DuplicatePaymentError,
  recordPaymentWithReceipt,
} from '../lib/estateService';
import { FIELD_LIMITS, formatNaira, getTodayISODate } from '../lib/formatters';
import { getDefaultPeriodForCategory, PaymentPeriodSelect } from './PaymentPeriodSelect';

interface RecordPaymentViewProps {
  residents: Resident[];
  payments: PaymentRecord[];
  summaries: ResidentDuesSummary[];
  settings: EstateSettings;
  user: User;
  preselectedResidentId: string | null;
  onClearPreselected: () => void;
  onPaymentRecorded: (payment: PaymentRecord) => void;
  onNavigate: (section: NavSection) => void;
}

export function RecordPaymentView({
  residents,
  payments,
  summaries,
  settings,
  user,
  preselectedResidentId,
  onClearPreselected,
  onPaymentRecorded,
  onNavigate,
}: RecordPaymentViewProps) {
  const [residentSearch, setResidentSearch] = useState('');
  const [selectedResidentId, setSelectedResidentId] = useState<string>(
    preselectedResidentId || ''
  );
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const [category, setCategory] = useState<PaymentCategory>('Security Dues');
  const [amount, setAmount] = useState<string>(String(settings.securityDuesTarget || ''));
  const [paymentDate, setPaymentDate] = useState<string>(getTodayISODate());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Bank Transfer');
  const [transactionRef, setTransactionRef] = useState<string>('');
  const [paymentPeriod, setPaymentPeriod] = useState<string>(() =>
    getDefaultPeriodForCategory('Security Dues', getTodayISODate(), settings.activePeriod)
  );
  const [remarks, setRemarks] = useState<string>('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);
  const [lastSuccessReceipt, setLastSuccessReceipt] = useState<PaymentRecord | null>(null);

  useEffect(() => {
    if (preselectedResidentId) {
      setSelectedResidentId(preselectedResidentId);
      const found = residents.find((r) => r.id === preselectedResidentId);
      if (found) {
        setResidentSearch(`${found.fullName} (${found.houseNumber})`);
      }
      onClearPreselected();
    }
  }, [preselectedResidentId, residents, onClearPreselected]);

  const selectedResident = residents.find((r) => r.id === selectedResidentId) || null;
  const selectedSummary = summaries.find((s) => s.resident.id === selectedResidentId) || null;

  const filteredResidents = residents.filter((r) => {
    const q = residentSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      r.fullName.toLowerCase().includes(q) ||
      r.houseNumber.toLowerCase().includes(q) ||
      r.blockStreet.toLowerCase().includes(q)
    );
  });

  const getTargetForCategory = (cat: PaymentCategory) => {
    if (cat === 'Security Dues') return settings.securityDuesTarget;
    if (cat === 'Development Fee') return settings.developmentFeeTarget;
    return settings.roadLevyTarget;
  };

  const getBalanceForCategory = (
    summary: ResidentDuesSummary,
    cat: PaymentCategory
  ) => {
    if (cat === 'Security Dues') return summary.securityBalance;
    if (cat === 'Development Fee') return summary.developmentBalance;
    return summary.roadLevyBalance;
  };

  const handleCategoryChange = (nextCategory: PaymentCategory) => {
    setCategory(nextCategory);
    setPaymentPeriod(getDefaultPeriodForCategory(nextCategory, paymentDate, settings.activePeriod));
    if (selectedSummary) {
      const remaining = getBalanceForCategory(selectedSummary, nextCategory);
      if (remaining > 0) {
        setAmount(String(remaining));
      } else {
        setAmount(String(getTargetForCategory(nextCategory)));
      }
    } else {
      setAmount(String(getTargetForCategory(nextCategory)));
    }
  };

  const handleSelectResident = (resident: Resident) => {
    setSelectedResidentId(resident.id);
    setResidentSearch(`${resident.fullName} (${resident.houseNumber})`);
    setDropdownOpen(false);

    const summary = summaries.find((s) => s.resident.id === resident.id);
    if (summary) {
      const remaining = getBalanceForCategory(summary, category);
      if (remaining > 0) {
        setAmount(String(remaining));
      }
    }
  };

  const executeRecord = async (allowDuplicateOverride: boolean) => {
    if (!selectedResident) {
      setErrorMsg('Please select a resident first.');
      return;
    }

    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setErrorMsg('Please enter a valid payment amount greater than ₦0.');
      return;
    }
    if (numericAmount > FIELD_LIMITS.maxAmount) {
      setErrorMsg('Payment amount exceeds maximum allowed limit.');
      return;
    }
    if (!paymentPeriod.trim()) {
      setErrorMsg('Payment period is required.');
      return;
    }

    setErrorMsg(null);
    setDuplicateWarning(null);
    setSubmitting(true);

    try {
      const recorded = await recordPaymentWithReceipt(
        {
          resident: selectedResident,
          category,
          amount: numericAmount,
          paymentDate,
          paymentMethod,
          transactionRef,
          paymentPeriod,
          remarks,
        },
        settings,
        payments,
        user,
        allowDuplicateOverride
      );

      setLastSuccessReceipt(recorded);
      setTransactionRef('');
      setRemarks('');
      onPaymentRecorded(recorded);
    } catch (err) {
      if (err instanceof DuplicatePaymentError) {
        if (err.isHardBlock) {
          setErrorMsg(err.message);
        } else {
          setDuplicateWarning(err.message);
        }
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to record payment.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await executeRecord(false);
  };

  if (residents.length === 0) {
    return (
      <div className="max-w-xl mx-auto bg-white border border-neutral-200 rounded-xl p-10 text-center space-y-4">
        <UserPlus className="w-8 h-8 text-neutral-400 mx-auto" />
        <div className="space-y-1">
          <h1 className="text-lg font-semibold text-neutral-900">
            Register a Resident Before Recording Payments
          </h1>
          <p className="text-sm text-neutral-600">
            Every payment is linked to a registered resident household so balances and receipts stay accurate.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('residents')}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F3D2E] hover:bg-[#14532D] rounded-lg transition-colors cursor-pointer"
        >
          Go to Residents
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div className="pb-4 border-b border-neutral-200">
        <h1 className="text-2xl font-bold text-neutral-900 tracking-tight">Record Payment</h1>
        <p className="text-sm text-neutral-600 mt-0.5">
          Record Security Dues, Development Fees, or Road Levy and generate an instant official receipt.
        </p>
      </div>

      {lastSuccessReceipt && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-emerald-950">
                Payment Recorded · {lastSuccessReceipt.receiptNumber}
              </p>
              <p className="text-xs text-emerald-800">
                {lastSuccessReceipt.residentName} · {formatNaira(lastSuccessReceipt.amount)} ({lastSuccessReceipt.category})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onPaymentRecorded(lastSuccessReceipt)}
            className="px-3 py-1.5 text-xs font-medium text-emerald-950 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            View Receipt
          </button>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="bg-white border border-neutral-200 rounded-xl p-6 space-y-5"
      >
        {errorMsg && (
          <div className="p-3.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {duplicateWarning && (
          <div className="p-4 bg-amber-50 border border-amber-300 rounded-lg space-y-3">
            <div className="flex items-start gap-2.5 text-sm text-amber-900">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <div>
                <p className="font-semibold">Possible Duplicate Entry Detected</p>
                <p className="text-xs mt-0.5">{duplicateWarning}</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={() => executeRecord(true)}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-amber-800 hover:bg-amber-900 rounded-lg cursor-pointer"
              >
                Confirm & Record Anyway
              </button>
              <button
                type="button"
                onClick={() => setDuplicateWarning(null)}
                className="px-3.5 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Resident Searchable Selector */}
        <div className="relative">
          <label className="block text-xs font-medium text-neutral-700 mb-1.5">
            Select Resident (Search by Name or House Number) *
          </label>
          <div className="relative">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={residentSearch}
              onFocus={() => setDropdownOpen(true)}
              onChange={(e) => {
                setResidentSearch(e.target.value);
                setSelectedResidentId('');
                setDropdownOpen(true);
              }}
              placeholder="Type resident name or house number..."
              className="w-full pl-10 pr-4 py-2.5 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
            />
          </div>

          {dropdownOpen && (
            <div className="absolute z-20 mt-1 w-full max-h-60 overflow-y-auto bg-white border border-neutral-200 rounded-lg shadow-lg divide-y divide-neutral-100">
              {filteredResidents.length === 0 ? (
                <div className="p-3 text-xs text-neutral-500">No matching residents</div>
              ) : (
                filteredResidents.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => handleSelectResident(r)}
                    className="w-full text-left px-4 py-2.5 hover:bg-[#F6F9F7] flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div>
                      <p className="text-sm font-medium text-neutral-900">{r.fullName}</p>
                      <p className="text-xs text-neutral-500">
                        {r.houseNumber} · {r.blockStreet}
                      </p>
                    </div>
                    <span className="text-xs font-mono-num text-neutral-500 shrink-0">
                      {r.phone}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}

          {selectedSummary && (
            <div className="mt-2.5 p-3 bg-[#F6F9F7] border border-neutral-200 rounded-lg flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <span className="text-neutral-500">Security Balance: </span>
                <span className="font-mono-num font-semibold text-neutral-900">
                  {formatNaira(selectedSummary.securityBalance)}
                </span>
              </div>
              <div>
                <span className="text-neutral-500">Development Balance: </span>
                <span className="font-mono-num font-semibold text-neutral-900">
                  {formatNaira(selectedSummary.developmentBalance)}
                </span>
              </div>
              <div>
                <span className="text-neutral-500">Road Levy Balance: </span>
                <span className="font-mono-num font-semibold text-neutral-900">
                  {formatNaira(selectedSummary.roadLevyBalance)}
                </span>
              </div>
              <div>
                <span className="text-neutral-500">Status: </span>
                <span className="font-semibold text-[#0F3D2E]">{selectedSummary.status}</span>
              </div>
            </div>
          )}
        </div>

        {/* Category Segmented Buttons */}
        <div>
          <label className="block text-xs font-medium text-neutral-700 mb-1.5">
            Payment Category *
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-1 bg-neutral-100 rounded-lg">
            {([
              { id: 'Security Dues', cadence: 'Monthly' },
              { id: 'Development Fee', cadence: 'One-Off' },
              { id: 'Road Levy', cadence: 'Annually' },
            ] as Array<{ id: PaymentCategory; cadence: string }>).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleCategoryChange(item.id)}
                className={`py-2 px-3 rounded-md transition-colors cursor-pointer text-center ${
                  category === item.id
                    ? 'bg-[#0F3D2E] text-white'
                    : 'text-neutral-700 hover:text-neutral-900'
                }`}
              >
                <span className="block text-sm font-medium whitespace-nowrap">{item.id}</span>
                <span
                  className={`block text-[11px] ${
                    category === item.id ? 'text-emerald-100/80' : 'text-neutral-500'
                  }`}
                >
                  {item.cadence}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Amount & Date */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-medium text-neutral-700">
                Amount Paid (₦) *
              </label>
              {selectedSummary && (
                <button
                  type="button"
                  onClick={() => {
                    const bal = getBalanceForCategory(selectedSummary, category);
                    if (bal > 0) setAmount(String(bal));
                  }}
                  className="text-xs font-medium text-[#0F3D2E] hover:underline cursor-pointer"
                >
                  Use balance
                </button>
              )}
            </div>
            <input
              type="number"
              required
              min={1}
              step="any"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="e.g. 60000"
              className="w-full px-3.5 py-2.5 text-sm font-mono-num border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-neutral-700 mb-1.5">
              Payment Date *
            </label>
            <input
              type="date"
              required
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm font-mono-num border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
            />
          </div>
        </div>

        {/* Payment Method & Period */}
        {category === 'Security Dues' ? (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                Payment Months (Monthly — Select One or More) *
              </label>
              <PaymentPeriodSelect
                key={category}
                mode="monthly"
                value={paymentPeriod}
                onChange={setPaymentPeriod}
                activePeriod={settings.activePeriod}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                  Payment Method *
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
                >
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Cash">Cash</option>
                  <option value="POS">POS</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                  Transaction Reference (Optional)
                </label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.transactionRefMax}
                  value={transactionRef}
                  onChange={(e) => setTransactionRef(e.target.value)}
                  placeholder="e.g. NIP-094823110 or POS Slip ID"
                  className="w-full px-3.5 py-2.5 text-sm font-mono-num border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
                />
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                  Payment Method *
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
                >
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Cash">Cash</option>
                  <option value="POS">POS</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                  {category === 'Development Fee'
                    ? 'Payment Schedule (One-Off)'
                    : 'Payment Period (Annually) *'}
                </label>
                <PaymentPeriodSelect
                  key={category}
                  mode={category === 'Development Fee' ? 'one-off' : 'annual'}
                  value={paymentPeriod}
                  onChange={setPaymentPeriod}
                  activePeriod={settings.activePeriod}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                Transaction Reference (Optional)
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.transactionRefMax}
                value={transactionRef}
                onChange={(e) => setTransactionRef(e.target.value)}
                placeholder="e.g. NIP-094823110 or POS Slip ID"
                className="w-full px-3.5 py-2.5 text-sm font-mono-num border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
              />
            </div>
          </>
        )}

        {/* Remarks */}
        <div>
          <label className="block text-xs font-medium text-neutral-700 mb-1.5">
            Remarks (Optional)
          </label>
          <textarea
            rows={2}
            maxLength={FIELD_LIMITS.remarksMax}
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="Any note about this payment..."
            className="w-full px-3.5 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
          />
        </div>

        <div className="pt-2 flex items-center justify-end gap-3 border-t border-neutral-100">
          <button
            type="submit"
            disabled={submitting}
            className="w-full sm:w-auto px-6 py-2.5 text-sm font-semibold text-white bg-[#0F3D2E] hover:bg-[#14532D] rounded-lg transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            {submitting ? 'Recording Payment...' : 'Record Payment & Generate Receipt'}
          </button>
        </div>
      </form>
    </div>
  );
}
