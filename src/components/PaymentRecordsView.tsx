import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check, Edit2, FileImage, Receipt, Search, Trash2, X } from 'lucide-react';
import type {
  EstateSettings,
  PaymentCategory,
  PaymentMethod,
  PaymentRecord,
  PaymentSubmission,
  Resident,
} from '../types/estate';
import type { User } from '../lib/firebase';
import {
  computeResidentSummaries,
  FIELD_LIMITS,
  formatDateDisplay,
  formatNaira,
  getPeriodSortKey,
  splitPaymentPeriods,
} from '../lib/formatters';
import {
  approvePaymentSubmission,
  deletePaymentWithAudit,
  rejectPaymentSubmission,
  updatePaymentWithAudit,
} from '../lib/estateService';
import { PaymentPeriodSelect } from './PaymentPeriodSelect';
import type { TransferReceiptTarget } from './TransferReceiptModal';

interface PaymentRecordsViewProps {
  residents: Resident[];
  payments: PaymentRecord[];
  submissions: PaymentSubmission[];
  settings: EstateSettings;
  user: User;
  focusApprovalsTrigger?: number;
  onViewReceipt: (payment: PaymentRecord) => void;
  onViewTransferReceipt?: (target: TransferReceiptTarget) => void;
}

export function PaymentRecordsView({
  residents,
  payments,
  submissions,
  settings,
  user,
  focusApprovalsTrigger = 0,
  onViewReceipt,
  onViewTransferReceipt,
}: PaymentRecordsViewProps) {
  const [activeTab, setActiveTab] = useState<'register' | 'ledger' | 'approvals'>('register');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | PaymentCategory>('ALL');
  const [periodFilter, setPeriodFilter] = useState<string>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  useEffect(() => {
    if (focusApprovalsTrigger > 0) {
      setActiveTab('approvals');
    }
  }, [focusApprovalsTrigger]);

  const [approvalBusyId, setApprovalBusyId] = useState<string | null>(null);
  const [approvalError, setApprovalError] = useState<string | null>(null);
  const [rejectingSubmission, setRejectingSubmission] = useState<PaymentSubmission | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [rejectSaving, setRejectSaving] = useState(false);

  const [editingPayment, setEditingPayment] = useState<PaymentRecord | null>(null);
  const [editCategory, setEditCategory] = useState<PaymentCategory>('Security Dues');
  const [editAmount, setEditAmount] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editMethod, setEditMethod] = useState<PaymentMethod>('Bank Transfer');
  const [editRef, setEditRef] = useState('');
  const [editPeriod, setEditPeriod] = useState('');
  const [editRemarks, setEditRemarks] = useState('');
  const [auditReason, setAuditReason] = useState('');
  const [editSaving, setEditSaving] = useState(false);

  const [deletingPayment, setDeletingPayment] = useState<PaymentRecord | null>(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteSaving, setDeleteSaving] = useState(false);

  const periods = useMemo(() => {
    const set = new Set<string>([settings.activePeriod]);
    for (const p of payments) {
      for (const part of splitPaymentPeriods(p.paymentPeriod)) {
        set.add(part);
      }
    }
    return Array.from(set).sort((a, b) => {
      const ka = getPeriodSortKey(a);
      const kb = getPeriodSortKey(b);
      if (ka !== kb) return ka - kb;
      return a.localeCompare(b);
    });
  }, [payments, settings.activePeriod]);

  const filteredPayments = useMemo(() => {
    return payments.filter((p) => {
      if (categoryFilter !== 'ALL' && p.category !== categoryFilter) return false;
      if (periodFilter !== 'ALL') {
        const parts = splitPaymentPeriods(p.paymentPeriod);
        if (p.paymentPeriod !== periodFilter && !parts.includes(periodFilter)) {
          return false;
        }
      }
      if (dateFrom && p.paymentDate < dateFrom) return false;
      if (dateTo && p.paymentDate > dateTo) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const match =
          p.residentName.toLowerCase().includes(q) ||
          p.houseNumber.toLowerCase().includes(q) ||
          p.receiptNumber.toLowerCase().includes(q) ||
          p.transactionRef.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [payments, categoryFilter, periodFilter, dateFrom, dateTo, searchQuery]);

  const registerRows = useMemo(() => {
    const summaries = computeResidentSummaries(
      residents,
      filteredPayments,
      settings,
      periodFilter
    );
    return summaries.filter((s) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.trim().toLowerCase();
      return (
        s.resident.fullName.toLowerCase().includes(q) ||
        s.resident.houseNumber.toLowerCase().includes(q) ||
        s.resident.blockStreet.toLowerCase().includes(q)
      );
    });
  }, [residents, filteredPayments, settings, periodFilter, searchQuery]);

  const openEditModal = (p: PaymentRecord) => {
    setEditingPayment(p);
    setEditCategory(p.category);
    setEditAmount(String(p.amount));
    setEditDate(p.paymentDate);
    setEditMethod(p.paymentMethod);
    setEditRef(p.transactionRef);
    setEditPeriod(p.paymentPeriod);
    setEditRemarks(p.remarks);
    setAuditReason('');
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingPayment) return;
    setEditSaving(true);
    try {
      await updatePaymentWithAudit(
        editingPayment,
        {
          category: editCategory,
          amount: Number(editAmount),
          paymentDate: editDate,
          paymentMethod: editMethod,
          transactionRef: editRef,
          paymentPeriod: editPeriod,
          remarks: editRemarks,
        },
        auditReason,
        user
      );
      setEditingPayment(null);
    } finally {
      setEditSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingPayment) return;
    setDeleteSaving(true);
    try {
      await deletePaymentWithAudit(deletingPayment, deleteReason, user);
      setDeletingPayment(null);
      setDeleteReason('');
    } finally {
      setDeleteSaving(false);
    }
  };

  const pendingSubmissions = useMemo(
    () => submissions.filter((s) => s.status === 'pending'),
    [submissions]
  );
  const reviewedSubmissions = useMemo(
    () => submissions.filter((s) => s.status !== 'pending'),
    [submissions]
  );

  const handleApproveSubmission = async (sub: PaymentSubmission) => {
    setApprovalError(null);
    setApprovalBusyId(sub.id);
    try {
      await approvePaymentSubmission(sub, settings, payments, user);
    } catch (err) {
      setApprovalError(err instanceof Error ? err.message : 'Unable to approve submission.');
    } finally {
      setApprovalBusyId(null);
    }
  };

  const handleConfirmRejectSubmission = async () => {
    if (!rejectingSubmission) return;
    setRejectSaving(true);
    try {
      await rejectPaymentSubmission(rejectingSubmission.id, rejectNote);
      setRejectingSubmission(null);
      setRejectNote('');
    } finally {
      setRejectSaving(false);
    }
  };

  const filteredTotal = filteredPayments.reduce((sum, p) => sum + p.amount, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-neutral-200">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 tracking-tight">Payment Records</h1>
          <p className="text-sm text-neutral-600 mt-0.5">
            Track resident payment status, approve resident submissions, and inspect transaction receipts.
          </p>
        </div>

        {/* View Switcher */}
        <div className="inline-flex flex-wrap items-center p-1 bg-neutral-100 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setActiveTab('register')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'register'
                ? 'bg-white text-neutral-900 shadow-xs'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            Resident Register
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('ledger')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'ledger'
                ? 'bg-white text-neutral-900 shadow-xs'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            Transactions ({filteredPayments.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('approvals')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'approvals'
                ? 'bg-white text-neutral-900 shadow-xs'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            Pending Approvals ({pendingSubmissions.length})
          </button>
        </div>
      </div>

      {activeTab !== 'approvals' && (
        <>
          {/* Filters Bar */}
          <div className="bg-white border border-neutral-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="relative lg:col-span-2">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by resident, house #, or receipt..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:border-[#0F3D2E]"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | PaymentCategory)}
              aria-label="Filter by category"
              className="px-3 py-2 text-sm bg-white border border-neutral-300 rounded-lg focus:outline-none focus:border-[#0F3D2E]"
            >
              <option value="ALL">All Categories</option>
              <option value="Security Dues">Security Dues</option>
              <option value="Development Fee">Development Fee</option>
              <option value="Road Levy">Road Levy</option>
            </select>

            <select
              value={periodFilter}
              onChange={(e) => setPeriodFilter(e.target.value)}
              aria-label="Filter by period"
              className="px-3 py-2 text-sm bg-white border border-neutral-300 rounded-lg focus:outline-none focus:border-[#0F3D2E]"
            >
              <option value="ALL">All Periods</option>
              {periods.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-2">
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                aria-label="From date"
                className="w-full px-2.5 py-2 text-xs font-mono-num border border-neutral-300 rounded-lg focus:outline-none focus:border-[#0F3D2E]"
              />
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                aria-label="To date"
                className="w-full px-2.5 py-2 text-xs font-mono-num border border-neutral-300 rounded-lg focus:outline-none focus:border-[#0F3D2E]"
              />
            </div>
          </div>

          {/* Filtered Sum Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-600 px-1">
            <span>
              Showing {activeTab === 'register' ? `${registerRows.length} residents` : `${filteredPayments.length} transactions`}
            </span>
            <span className="font-mono-num font-semibold text-[#0F3D2E]">
              Filtered Total Collected: {formatNaira(filteredTotal)}
            </span>
          </div>
        </>
      )}

      {activeTab === 'register' ? (
        <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-medium text-neutral-500">
                  <th className="py-3 px-4">Resident</th>
                  <th className="py-3 px-4">House No.</th>
                  <th className="py-3 px-4 text-right">Security Dues Paid</th>
                  <th className="py-3 px-4">Month / Period Paid</th>
                  <th className="py-3 px-4 text-right">Development Fee Paid</th>
                  <th className="py-3 px-4 text-right">Road Levy Paid</th>
                  <th className="py-3 px-4 text-right">Outstanding Balance</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Last Payment</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-sm">
                {registerRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-sm text-neutral-500">
                      No matching resident records found.
                    </td>
                  </tr>
                ) : (
                  registerRows.map((row) => {
                    const statusStyle =
                      row.status === 'Paid'
                        ? 'text-emerald-700'
                        : row.status === 'Partially Paid'
                        ? 'text-amber-700'
                        : 'text-red-700';

                    return (
                      <tr key={row.resident.id} className="hover:bg-neutral-50/70">
                        <td className="py-3 px-4 font-medium text-neutral-900">
                          {row.resident.fullName}
                        </td>
                        <td className="py-3 px-4 text-neutral-700">
                          {row.resident.houseNumber}
                        </td>
                        <td className="py-3 px-4 font-mono-num text-right text-neutral-900">
                          {formatNaira(row.securityPaid)}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          {row.securityPaidMonths.length > 0 ? (
                            <div className="space-y-0.5">
                              <p className="font-medium text-neutral-800">
                                {row.securityPaidMonths.join(', ')}
                              </p>
                              {row.otherPaidPeriods.length > 0 && (
                                <p className="text-[11px] text-neutral-500">
                                  {row.otherPaidPeriods.join(', ')}
                                </p>
                              )}
                            </div>
                          ) : row.otherPaidPeriods.length > 0 ? (
                            <p className="text-neutral-600">{row.otherPaidPeriods.join(', ')}</p>
                          ) : (
                            <span className="text-neutral-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono-num text-right text-neutral-900">
                          {formatNaira(row.developmentPaid)}
                        </td>
                        <td className="py-3 px-4 font-mono-num text-right text-neutral-900">
                          {formatNaira(row.roadLevyPaid)}
                        </td>
                        <td className="py-3 px-4 font-mono-num text-right font-semibold text-amber-800">
                          {formatNaira(row.totalBalance)}
                        </td>
                        <td className={`py-3 px-4 text-xs font-semibold whitespace-nowrap ${statusStyle}`}>
                          {row.status}
                        </td>
                        <td className="py-3 px-4 font-mono-num text-xs text-neutral-600 whitespace-nowrap">
                          {row.lastPaymentDate ? formatDateDisplay(row.lastPaymentDate) : '—'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : activeTab === 'ledger' ? (
        <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-medium text-neutral-500">
                  <th className="py-3 px-4">Receipt</th>
                  <th className="py-3 px-4">Resident</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Month / Period</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Method & Ref</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-sm">
                {filteredPayments.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-sm text-neutral-500">
                      No payment transactions match your filters.
                    </td>
                  </tr>
                ) : (
                  filteredPayments.map((p) => (
                    <tr key={p.id} className="hover:bg-neutral-50/70">
                      <td className="py-3 px-4 font-mono-num text-xs font-medium text-neutral-800 whitespace-nowrap">
                        {p.receiptNumber}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-neutral-900">{p.residentName}</p>
                        <p className="text-xs text-neutral-500">{p.houseNumber}</p>
                      </td>
                      <td className="py-3 px-4 text-neutral-700 whitespace-nowrap">{p.category}</td>
                      <td className="py-3 px-4 text-xs text-neutral-600">{p.paymentPeriod}</td>
                      <td className="py-3 px-4 font-mono-num text-xs text-neutral-600 whitespace-nowrap">
                        {formatDateDisplay(p.paymentDate)}
                      </td>
                      <td className="py-3 px-4">
                        <p className="text-xs text-neutral-800">{p.paymentMethod}</p>
                        {p.transactionRef && (
                          <p className="text-xs font-mono-num text-neutral-500">{p.transactionRef}</p>
                        )}
                      </td>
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
                            onClick={() => onViewReceipt(p)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#0F3D2E] hover:underline cursor-pointer"
                          >
                            <Receipt className="w-3.5 h-3.5" />
                            Receipt
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            className="text-neutral-600 hover:text-neutral-900 cursor-pointer"
                            title="Edit payment"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingPayment(p)}
                            className="text-red-600 hover:text-red-800 cursor-pointer"
                            title="Delete payment"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {approvalError && (
            <div className="p-3.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-xl">
              {approvalError}
            </div>
          )}

          <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 bg-amber-50/70 border-b border-amber-200">
              <h2 className="text-sm font-semibold text-neutral-900">
                Awaiting Administrator Approval ({pendingSubmissions.length})
              </h2>
              <p className="text-xs text-neutral-600 mt-0.5">
                Approving a new payment generates an official receipt immediately. Approving an update request modifies the existing receipt and logs an audit entry.
              </p>
            </div>

            {pendingSubmissions.length === 0 ? (
              <div className="p-10 text-center text-sm text-neutral-500">
                No resident payment submissions or update requests awaiting review.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-medium text-neutral-500">
                      <th className="py-3 px-4">Resident</th>
                      <th className="py-3 px-4">Request Type</th>
                      <th className="py-3 px-4">Category &amp; Period</th>
                      <th className="py-3 px-4">Date &amp; Method</th>
                      <th className="py-3 px-4 text-right">Amount</th>
                      <th className="py-3 px-4 text-right">Decision</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 text-sm">
                    {pendingSubmissions.map((s) => {
                      const original = s.replacesPaymentId
                        ? payments.find((p) => p.id === s.replacesPaymentId)
                        : undefined;
                      return (
                        <tr key={s.id} className="hover:bg-neutral-50/70">
                          <td className="py-3 px-4">
                            <p className="font-medium text-neutral-900">{s.residentName}</p>
                            <p className="text-xs text-neutral-500">
                              {s.houseNumber} · {s.blockStreet}
                            </p>
                          </td>
                          <td className="py-3 px-4 text-xs">
                            {s.replacesPaymentId ? (
                              <div>
                                <span className="font-semibold text-amber-800">
                                  Update {original?.receiptNumber || 'Receipt'}
                                </span>
                                {original && (
                                  <p className="text-[11px] text-neutral-500 mt-0.5">
                                    Was: {formatNaira(original.amount)} · {original.paymentPeriod}
                                  </p>
                                )}
                              </div>
                            ) : (
                              <span className="font-semibold text-[#0F3D2E]">New Payment</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-xs">
                            <p className="font-medium text-neutral-800">{s.category}</p>
                            <p className="text-neutral-600">{s.paymentPeriod}</p>
                            {s.remarks && (
                              <p className="text-[11px] text-neutral-500 mt-0.5">
                                Note: {s.remarks}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-4 text-xs">
                            <p className="font-mono-num text-neutral-700">
                              {formatDateDisplay(s.paymentDate)}
                            </p>
                            <p className="text-neutral-600">
                              {s.paymentMethod}
                              {s.transactionRef ? ` · ${s.transactionRef}` : ''}
                            </p>
                          </td>
                          <td className="py-3 px-4 font-mono-num font-semibold text-[#0F3D2E] text-right whitespace-nowrap">
                            {formatNaira(s.amount)}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              {s.transferReceiptId && onViewTransferReceipt && (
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
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#0F3D2E] bg-[#F6F9F7] border border-[#0F3D2E]/30 hover:bg-emerald-50 rounded-lg cursor-pointer whitespace-nowrap"
                                >
                                  <FileImage className="w-3.5 h-3.5" />
                                  View Receipt
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={approvalBusyId === s.id}
                                onClick={() => handleApproveSubmission(s)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F3D2E] hover:bg-[#14532D] rounded-lg disabled:opacity-50 cursor-pointer whitespace-nowrap"
                              >
                                <Check className="w-3.5 h-3.5" />
                                {approvalBusyId === s.id
                                  ? 'Approving...'
                                  : s.replacesPaymentId
                                  ? 'Approve Update'
                                  : 'Approve & Issue Receipt'}
                              </button>
                              <button
                                type="button"
                                disabled={approvalBusyId === s.id}
                                onClick={() => {
                                  setRejectingSubmission(s);
                                  setRejectNote('');
                                }}
                                className="px-3 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg disabled:opacity-50 cursor-pointer whitespace-nowrap"
                              >
                                Decline
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {reviewedSubmissions.length > 0 && (
            <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3 border-b border-neutral-200 bg-neutral-50">
                <h3 className="text-xs font-semibold text-neutral-700">
                  Recently Reviewed Submissions ({reviewedSubmissions.length})
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-medium text-neutral-500">
                      <th className="py-2.5 px-4">Resident</th>
                      <th className="py-2.5 px-4">Category &amp; Period</th>
                      <th className="py-2.5 px-4 text-right">Amount</th>
                      <th className="py-2.5 px-4">Outcome</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 text-xs">
                    {reviewedSubmissions.slice(0, 20).map((s) => (
                      <tr key={s.id}>
                        <td className="py-2.5 px-4 font-medium text-neutral-900">
                          {s.residentName} ({s.houseNumber})
                        </td>
                        <td className="py-2.5 px-4 text-neutral-600">
                          {s.category} · {s.paymentPeriod}
                        </td>
                        <td className="py-2.5 px-4 font-mono-num text-right font-semibold text-neutral-800">
                          {formatNaira(s.amount)}
                        </td>
                        <td className="py-2.5 px-4">
                          <span
                            className={`font-semibold ${
                              s.status === 'approved' ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {s.status === 'approved' ? 'Approved' : 'Declined'}
                          </span>
                          {s.approvedReceiptNumber && (
                            <span className="ml-2 font-mono-num text-neutral-500">
                              {s.approvedReceiptNumber}
                            </span>
                          )}
                          {s.adminNote && (
                            <span className="ml-2 text-neutral-500">({s.adminNote})</span>
                          )}
                          {s.transferReceiptId && onViewTransferReceipt && (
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
                              className="ml-3 inline-flex items-center gap-1 font-medium text-[#0F3D2E] hover:underline cursor-pointer"
                            >
                              <FileImage className="w-3 h-3" />
                              Transfer Proof
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Edit Payment Modal */}
      {editingPayment && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-neutral-200 rounded-xl max-w-lg w-full overflow-hidden my-auto">
            <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-neutral-900">Edit Payment Entry</h2>
                <p className="text-xs text-neutral-500 font-mono-num">
                  {editingPayment.receiptNumber} · {editingPayment.residentName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingPayment(null)}
                className="p-1.5 text-neutral-500 hover:text-neutral-900 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Category
                  </label>
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value as PaymentCategory)}
                    className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg"
                  >
                    <option value="Security Dues">Security Dues</option>
                    <option value="Development Fee">Development Fee</option>
                    <option value="Road Levy">Road Levy</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Amount (₦)
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    step="any"
                    value={editAmount}
                    onChange={(e) => setEditAmount(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono-num border border-neutral-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Payment Date
                  </label>
                  <input
                    type="date"
                    required
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono-num border border-neutral-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Payment Method
                  </label>
                  <select
                    value={editMethod}
                    onChange={(e) => setEditMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg"
                  >
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cash">Cash</option>
                    <option value="POS">POS</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Payment Period
                </label>
                <PaymentPeriodSelect
                  key={editCategory}
                  mode={editCategory === 'Security Dues' ? 'monthly' : 'all'}
                  value={editPeriod}
                  onChange={setEditPeriod}
                  activePeriod={settings.activePeriod}
                  extraOptions={periods}
                  className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Transaction Ref
                </label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.transactionRefMax}
                  value={editRef}
                  onChange={(e) => setEditRef(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-num border border-neutral-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">Remarks</label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.remarksMax}
                  value={editRemarks}
                  onChange={(e) => setEditRemarks(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Reason for Change (Logged to Audit History)
                </label>
                <input
                  type="text"
                  required
                  value={auditReason}
                  onChange={(e) => setAuditReason(e.target.value)}
                  placeholder="e.g. Corrected bank transfer amount"
                  className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-3 border-t border-neutral-100">
                <button
                  type="button"
                  onClick={() => setEditingPayment(null)}
                  className="px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-100 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="px-4 py-2 text-sm font-medium text-white bg-[#0F3D2E] hover:bg-[#14532D] rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  {editSaving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingPayment && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-neutral-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h2 className="text-base font-semibold text-neutral-900">
              Delete Payment Record?
            </h2>
            <p className="text-sm text-neutral-600">
              You are removing receipt{' '}
              <span className="font-mono-num font-semibold text-neutral-900">
                {deletingPayment.receiptNumber}
              </span>{' '}
              ({formatNaira(deletingPayment.amount)} for {deletingPayment.residentName}). This action will be permanently recorded in the audit log.
            </p>
            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">
                Reason for Deletion *
              </label>
              <input
                type="text"
                required
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                placeholder="e.g. Reversed bank transfer"
                className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg"
              />
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeletingPayment(null)}
                className="px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-100 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteSaving || !deleteReason.trim()}
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-sm font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {deleteSaving ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Reject Submission Modal */}
      {rejectingSubmission && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-neutral-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h2 className="text-base font-semibold text-neutral-900">
              Decline Resident Payment Submission?
            </h2>
            <p className="text-sm text-neutral-600">
              You are declining {formatNaira(rejectingSubmission.amount)} ({rejectingSubmission.category}) submitted by{' '}
              <span className="font-semibold text-neutral-900">{rejectingSubmission.residentName}</span>. The resident will see your note and can edit and resubmit.
            </p>
            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">
                Reason / Note for Resident (Optional)
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.remarksMax}
                value={rejectNote}
                onChange={(e) => setRejectNote(e.target.value)}
                placeholder="e.g. Transfer reference not found in estate bank statement"
                className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg"
              />
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setRejectingSubmission(null)}
                className="px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-100 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={rejectSaving}
                onClick={handleConfirmRejectSubmission}
                className="px-4 py-2 text-sm font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {rejectSaving ? 'Declining...' : 'Decline Submission'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
