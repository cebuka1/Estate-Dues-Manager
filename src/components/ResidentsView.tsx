import { useState, type FormEvent } from 'react';
import { Edit2, History, Plus, Search, Trash2, UserPlus, X } from 'lucide-react';
import {
  APARTMENT_TYPES,
  type EstateSettings,
  type PaymentRecord,
  type Resident,
  type ResidentDuesSummary,
} from '../types/estate';
import type { User } from '../lib/firebase';
import {
  createResident,
  deleteResidentAndPayments,
  updateResident,
  type ResidentInput,
} from '../lib/estateService';
import {
  FIELD_LIMITS,
  formatDateDisplay,
  formatNaira,
  getTodayISODate,
} from '../lib/formatters';

interface ResidentsViewProps {
  residents: Resident[];
  payments: PaymentRecord[];
  summaries: ResidentDuesSummary[];
  settings: EstateSettings;
  user: User;
  onRecordPaymentForResident: (resident: Resident) => void;
  onViewReceipt: (payment: PaymentRecord) => void;
}

export function ResidentsView({
  residents,
  payments,
  summaries,
  settings,
  user,
  onRecordPaymentForResident,
  onViewReceipt,
}: ResidentsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingResident, setEditingResident] = useState<Resident | null>(null);
  const [historyResident, setHistoryResident] = useState<Resident | null>(null);

  const [formState, setFormState] = useState<ResidentInput>({
    fullName: '',
    phone: '',
    houseNumber: '',
    blockStreet: '',
    apartmentType: '',
    email: '',
    dateRegistered: getTodayISODate(),
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [deletingResident, setDeletingResident] = useState<Resident | null>(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const summaryMap = new Map(summaries.map((s) => [s.resident.id, s]));

  const filteredResidents = residents.filter((r) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      r.fullName.toLowerCase().includes(q) ||
      r.houseNumber.toLowerCase().includes(q) ||
      r.phone.toLowerCase().includes(q) ||
      r.blockStreet.toLowerCase().includes(q) ||
      (r.apartmentType && r.apartmentType.toLowerCase().includes(q))
    );
  });

  const openAddModal = () => {
    setEditingResident(null);
    setFormState({
      fullName: '',
      phone: '',
      houseNumber: '',
      blockStreet: '',
      apartmentType: '',
      email: '',
      dateRegistered: getTodayISODate(),
    });
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (r: Resident) => {
    setEditingResident(r);
    setFormState({
      fullName: r.fullName,
      phone: r.phone,
      houseNumber: r.houseNumber,
      blockStreet: r.blockStreet,
      apartmentType: r.apartmentType || '',
      email: r.email || '',
      dateRegistered: r.dateRegistered,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (formState.fullName.trim().length < FIELD_LIMITS.fullNameMin) {
      setFormError('Full name must be at least 2 characters.');
      return;
    }
    if (formState.phone.trim().length < FIELD_LIMITS.phoneMin) {
      setFormError('Please enter a valid phone number.');
      return;
    }
    if (formState.houseNumber.trim().length < FIELD_LIMITS.houseNumberMin) {
      setFormError('House number is required.');
      return;
    }
    if (formState.blockStreet.trim().length < FIELD_LIMITS.blockStreetMin) {
      setFormError('Block or street name is required.');
      return;
    }
    if (!formState.apartmentType.trim()) {
      setFormError('Please select the apartment type.');
      return;
    }

    setSaving(true);
    try {
      if (editingResident) {
        await updateResident(editingResident.id, formState);
      } else {
        await createResident(formState, user);
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save resident.');
    } finally {
      setSaving(false);
    }
  };

  const historyPayments = historyResident
    ? payments.filter((p) => p.residentId === historyResident.id)
    : [];
  const historySummary = historyResident ? summaryMap.get(historyResident.id) : undefined;
  const deletingResidentPayments = deletingResident
    ? payments.filter((p) => p.residentId === deletingResident.id)
    : [];

  const handleConfirmDeleteResident = async () => {
    if (!deletingResident) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteResidentAndPayments(
        deletingResident,
        deletingResidentPayments,
        deleteReason,
        user
      );
      if (historyResident?.id === deletingResident.id) {
        setHistoryResident(null);
      }
      setDeletingResident(null);
      setDeleteReason('');
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Failed to delete resident.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-neutral-200">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 tracking-tight">Residents</h1>
          <p className="text-sm text-neutral-600 mt-0.5">
            {residents.length} registered households in {settings.estateName}
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F3D2E] hover:bg-[#14532D] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          Register Resident
        </button>
      </div>

      {/* Search Bar */}
      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search by name, house number, apartment type, or phone..."
          className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
        />
      </div>

      {/* Residents Directory */}
      {filteredResidents.length === 0 ? (
        <div className="bg-white border border-neutral-200 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm font-medium text-neutral-900">
            {residents.length === 0 ? 'No residents registered yet' : 'No matching residents found'}
          </p>
          <p className="text-xs text-neutral-500">
            {residents.length === 0
              ? 'Add your first estate resident to begin tracking Security Dues and Development Fees.'
              : 'Try searching with a different name, house number, or phone number.'}
          </p>
          {residents.length === 0 && (
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F3D2E] hover:bg-[#14532D] rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Register First Resident
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-medium text-neutral-500">
                  <th className="py-3 px-4">Resident Name</th>
                  <th className="py-3 px-4">House & Street</th>
                  <th className="py-3 px-4">Apartment Type</th>
                  <th className="py-3 px-4">Phone</th>
                  <th className="py-3 px-4">Date Registered</th>
                  <th className="py-3 px-4 text-right">Paid ({settings.activePeriod.split(' ')[0]})</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-sm">
                {filteredResidents.map((r) => {
                  const summary = summaryMap.get(r.id);
                  const statusColor =
                    summary?.status === 'Paid'
                      ? 'text-emerald-700'
                      : summary?.status === 'Partially Paid'
                      ? 'text-amber-700'
                      : 'text-red-700';

                  return (
                    <tr key={r.id} className="hover:bg-neutral-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <p className="font-medium text-neutral-900">{r.fullName}</p>
                        {r.email && <p className="text-xs text-neutral-500">{r.email}</p>}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-neutral-800">{r.houseNumber}</p>
                        <p className="text-xs text-neutral-500">{r.blockStreet}</p>
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-neutral-700 whitespace-nowrap">
                        {r.apartmentType || '—'}
                      </td>
                      <td className="py-3 px-4 font-mono-num text-xs text-neutral-700 whitespace-nowrap">
                        {r.phone}
                      </td>
                      <td className="py-3 px-4 font-mono-num text-xs text-neutral-600 whitespace-nowrap">
                        {formatDateDisplay(r.dateRegistered)}
                      </td>
                      <td className="py-3 px-4 font-mono-num font-medium text-neutral-900 text-right whitespace-nowrap">
                        {formatNaira(summary?.totalPaid || 0)}
                      </td>
                      <td className={`py-3 px-4 text-xs font-semibold whitespace-nowrap ${statusColor}`}>
                        {summary?.status || 'Outstanding'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => setHistoryResident(r)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-neutral-700 hover:text-neutral-950 cursor-pointer"
                          >
                            <History className="w-3.5 h-3.5" />
                            History
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(r)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-neutral-700 hover:text-neutral-950 cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeletingResident(r);
                              setDeleteReason('');
                              setDeleteError(null);
                            }}
                            className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:text-red-900 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => onRecordPaymentForResident(r)}
                            className="text-xs font-semibold text-[#0F3D2E] hover:underline cursor-pointer"
                          >
                            Pay
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Resident Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-neutral-200 rounded-xl max-w-lg w-full overflow-hidden my-auto">
            <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-neutral-900">
                {editingResident ? 'Edit Resident Information' : 'Register New Resident'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-neutral-500 hover:text-neutral-900 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {formError && (
                <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.fullNameMax}
                  value={formState.fullName}
                  onChange={(e) => setFormState({ ...formState, fullName: e.target.value })}
                  placeholder="e.g. Chukwuemeka Okafor"
                  className="w-full px-3.5 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    House Number *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={FIELD_LIMITS.houseNumberMax}
                    value={formState.houseNumber}
                    onChange={(e) => setFormState({ ...formState, houseNumber: e.target.value })}
                    placeholder="e.g. House 12"
                    className="w-full px-3.5 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Block / Street *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={FIELD_LIMITS.blockStreetMax}
                    value={formState.blockStreet}
                    onChange={(e) => setFormState({ ...formState, blockStreet: e.target.value })}
                    placeholder="e.g. Block A, Palm Avenue"
                    className="w-full px-3.5 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Type of Apartment *
                </label>
                <select
                  required
                  value={formState.apartmentType}
                  onChange={(e) => setFormState({ ...formState, apartmentType: e.target.value })}
                  className="w-full px-3.5 py-2 text-sm bg-white border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
                >
                  <option value="">Select apartment type...</option>
                  {APARTMENT_TYPES.map((apt) => (
                    <option key={apt} value={apt}>
                      {apt}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Phone Number *
                  </label>
                  <input
                    type="tel"
                    required
                    maxLength={FIELD_LIMITS.phoneMax}
                    value={formState.phone}
                    onChange={(e) => setFormState({ ...formState, phone: e.target.value })}
                    placeholder="e.g. 0803 412 8890"
                    className="w-full px-3.5 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Date Registered *
                  </label>
                  <input
                    type="date"
                    required
                    value={formState.dateRegistered}
                    onChange={(e) => setFormState({ ...formState, dateRegistered: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Email Address (Optional)
                </label>
                <input
                  type="email"
                  maxLength={FIELD_LIMITS.emailMax}
                  value={formState.email}
                  onChange={(e) => setFormState({ ...formState, email: e.target.value })}
                  placeholder="resident@example.com"
                  className="w-full px-3.5 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-3 border-t border-neutral-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-100 rounded-lg transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-medium text-white bg-[#0F3D2E] hover:bg-[#14532D] rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'Saving...' : editingResident ? 'Update Resident' : 'Save Resident'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Individual Resident Payment History Modal */}
      {historyResident && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-neutral-200 rounded-xl max-w-2xl w-full overflow-hidden my-auto">
            <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-neutral-900">
                  {historyResident.fullName}
                </h2>
                <p className="text-xs text-neutral-500">
                  {historyResident.houseNumber}, {historyResident.blockStreet}
                  {historyResident.apartmentType ? ` · Apartment: ${historyResident.apartmentType}` : ''} · {historyResident.phone}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryResident(null)}
                className="p-1.5 text-neutral-500 hover:text-neutral-900 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {/* Summary Strip for Active Period */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 bg-neutral-50 border border-neutral-200 rounded-lg">
                <div>
                  <p className="text-xs text-neutral-500">Security Dues Paid</p>
                  <p className="text-base font-bold text-[#0F3D2E] font-mono-num">
                    {formatNaira(historySummary?.securityPaid || 0)}
                  </p>
                  <p className="text-xs text-neutral-500 font-mono-num">
                    Target: {formatNaira(settings.securityDuesTarget)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-neutral-500">Development Fee Paid</p>
                  <p className="text-base font-bold text-[#0F3D2E] font-mono-num">
                    {formatNaira(historySummary?.developmentPaid || 0)}
                  </p>
                  <p className="text-xs text-neutral-500 font-mono-num">
                    Target: {formatNaira(settings.developmentFeeTarget)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-neutral-500">Road Levy Paid</p>
                  <p className="text-base font-bold text-[#0F3D2E] font-mono-num">
                    {formatNaira(historySummary?.roadLevyPaid || 0)}
                  </p>
                  <p className="text-xs text-neutral-500 font-mono-num">
                    Target: {formatNaira(settings.roadLevyTarget)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-neutral-500">Outstanding Balance</p>
                  <p className="text-base font-bold text-amber-700 font-mono-num">
                    {formatNaira(historySummary?.totalBalance || 0)}
                  </p>
                  <p className="text-xs text-neutral-500">
                    Status: <span className="font-medium text-neutral-800">{historySummary?.status || 'Outstanding'}</span>
                  </p>
                </div>
              </div>

              {/* Payment History List */}
              {historyPayments.length === 0 ? (
                <div className="py-8 text-center text-sm text-neutral-500">
                  No payments recorded for this resident yet.
                </div>
              ) : (
                <div className="border border-neutral-200 rounded-lg overflow-hidden">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-neutral-50 border-b border-neutral-200 text-xs font-medium text-neutral-500">
                        <th className="py-2.5 px-3">Receipt</th>
                        <th className="py-2.5 px-3">Category</th>
                        <th className="py-2.5 px-3">Period</th>
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3 text-right">Amount</th>
                        <th className="py-2.5 px-3 text-right">Receipt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100 text-xs">
                      {historyPayments.map((p) => (
                        <tr key={p.id}>
                          <td className="py-2.5 px-3 font-mono-num font-medium text-neutral-800">
                            {p.receiptNumber}
                          </td>
                          <td className="py-2.5 px-3 text-neutral-700">{p.category}</td>
                          <td className="py-2.5 px-3 text-neutral-600">{p.paymentPeriod}</td>
                          <td className="py-2.5 px-3 font-mono-num text-neutral-600">
                            {formatDateDisplay(p.paymentDate)}
                          </td>
                          <td className="py-2.5 px-3 font-mono-num font-semibold text-[#0F3D2E] text-right">
                            {formatNaira(p.amount)}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => onViewReceipt(p)}
                              className="font-medium text-[#0F3D2E] hover:underline cursor-pointer"
                            >
                              View
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = historyResident;
                    setHistoryResident(null);
                    onRecordPaymentForResident(target);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F3D2E] hover:bg-[#14532D] rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Record Payment for Resident
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryResident(null)}
                  className="px-4 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-100 rounded-lg cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Resident Confirmation Modal */}
      {deletingResident && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-neutral-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h2 className="text-base font-semibold text-neutral-900">
              Delete Resident Record?
            </h2>
            <p className="text-sm text-neutral-600">
              You are about to remove{' '}
              <span className="font-semibold text-neutral-900">{deletingResident.fullName}</span>{' '}
              ({deletingResident.houseNumber} · {deletingResident.blockStreet}).
              {deletingResidentPayments.length > 0 && (
                <>
                  {' '}
                  This resident has{' '}
                  <span className="font-semibold text-red-700">
                    {deletingResidentPayments.length} recorded payment(s)
                  </span>
                  , which will also be removed and logged in the audit trail.
                </>
              )}
            </p>
            {deleteError && (
              <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
                {deleteError}
              </div>
            )}
            {deletingResidentPayments.length > 0 && (
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Reason for Deletion
                </label>
                <input
                  type="text"
                  value={deleteReason}
                  onChange={(e) => setDeleteReason(e.target.value)}
                  placeholder="e.g. Duplicate registration or resident moved out"
                  className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg"
                />
              </div>
            )}
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeletingResident(null)}
                className="px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-100 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDeleteResident}
                className="px-4 py-2 text-sm font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {deleting ? 'Deleting...' : 'Delete Resident'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
