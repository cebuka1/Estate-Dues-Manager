import { useState, type FormEvent } from 'react';
import { Check, Edit2, History, Plus, Search, Trash2, UserPlus, X } from 'lucide-react';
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
  setResidentApprovalStatus,
  updateResident,
  type ResidentInput,
} from '../lib/estateService';
import {
  FIELD_LIMITS,
  formatDateDisplay,
  formatNaira,
  getTodayISODate,
  isResidentApproved,
} from '../lib/formatters';
import { HouseholdDetailsFields } from './HouseholdDetailsFields';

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
  const [occupancyFilter, setOccupancyFilter] = useState<'ALL' | 'Landlord' | 'Tenant'>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingResident, setEditingResident] = useState<Resident | null>(null);
  const [historyResident, setHistoryResident] = useState<Resident | null>(null);

  const [formState, setFormState] = useState<ResidentInput>({
    fullName: '',
    phone: '',
    houseNumber: '',
    blockStreet: '',
    apartmentType: '',
    occupancyType: 'Tenant',
    householdSize: 1,
    householdMembers: [],
    email: '',
    dateRegistered: getTodayISODate(),
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [deletingResident, setDeletingResident] = useState<Resident | null>(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [approvalBusyId, setApprovalBusyId] = useState<string | null>(null);
  const [approvalError, setApprovalError] = useState<string | null>(null);

  const pendingResidents = residents.filter((r) => r.approvalStatus === 'pending');
  const rejectedResidents = residents.filter((r) => r.approvalStatus === 'rejected');
  const approvedResidents = residents.filter(isResidentApproved);
  const landlordCount = approvedResidents.filter((r) => r.occupancyType === 'Landlord').length;
  const tenantCount = approvedResidents.filter((r) => r.occupancyType === 'Tenant').length;

  const summaryMap = new Map(summaries.map((s) => [s.resident.id, s]));

  const filteredResidents = approvedResidents.filter((r) => {
    if (occupancyFilter !== 'ALL' && (r.occupancyType || 'Tenant') !== occupancyFilter) {
      return false;
    }
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      r.fullName.toLowerCase().includes(q) ||
      r.houseNumber.toLowerCase().includes(q) ||
      r.phone.toLowerCase().includes(q) ||
      r.blockStreet.toLowerCase().includes(q) ||
      (r.occupancyType && r.occupancyType.toLowerCase().includes(q)) ||
      (r.apartmentType && r.apartmentType.toLowerCase().includes(q))
    );
  });

  const handleApprovalAction = async (
    residentId: string,
    status: 'approved' | 'rejected'
  ) => {
    setApprovalError(null);
    setApprovalBusyId(residentId);
    try {
      await setResidentApprovalStatus(residentId, status);
    } catch (err) {
      setApprovalError(err instanceof Error ? err.message : 'Unable to update approval status.');
    } finally {
      setApprovalBusyId(null);
    }
  };

  const openAddModal = () => {
    setEditingResident(null);
    setFormState({
      fullName: '',
      phone: '',
      houseNumber: '',
      blockStreet: '',
      apartmentType: '',
      occupancyType: 'Tenant',
      householdSize: 1,
      householdMembers: [],
      email: '',
      dateRegistered: getTodayISODate(),
    });
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (r: Resident) => {
    const members = r.householdMembers || [];
    setEditingResident(r);
    setFormState({
      fullName: r.fullName,
      phone: r.phone,
      houseNumber: r.houseNumber,
      blockStreet: r.blockStreet,
      apartmentType: r.apartmentType || '',
      occupancyType: r.occupancyType || 'Tenant',
      householdSize: r.householdSize || Math.max(1, 1 + members.length),
      householdMembers: members,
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
            {approvedResidents.length} approved households ({landlordCount} Landlords · {tenantCount} Tenants) in {settings.estateName}
            {pendingResidents.length > 0 ? ` · ${pendingResidents.length} awaiting approval` : ''}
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

      {/* Pending Self-Registered Resident Approvals */}
      {pendingResidents.length > 0 && (
        <section className="bg-white border border-amber-300 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 bg-amber-50/70 border-b border-amber-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-neutral-900">
                Pending Resident Approvals ({pendingResidents.length})
              </h2>
              <p className="text-xs text-neutral-600">
                Self-registered households wait here until approved before appearing in the estate directory or unlocking their portal.
              </p>
            </div>
          </div>
          {approvalError && (
            <div className="mx-5 mt-3 p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {approvalError}
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-medium text-neutral-500">
                  <th className="py-2.5 px-4">Resident</th>
                  <th className="py-2.5 px-4">House &amp; Street</th>
                  <th className="py-2.5 px-4">Residency &amp; Household</th>
                  <th className="py-2.5 px-4">Phone</th>
                  <th className="py-2.5 px-4">Submitted</th>
                  <th className="py-2.5 px-4 text-right">Decision</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-sm">
                {pendingResidents.map((r) => (
                  <tr key={r.id} className="hover:bg-neutral-50/70">
                    <td className="py-3 px-4">
                      <p className="font-medium text-neutral-900">{r.fullName}</p>
                      {r.email && <p className="text-xs text-neutral-500">{r.email}</p>}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-neutral-800">{r.houseNumber}</p>
                      <p className="text-xs text-neutral-500">{r.blockStreet}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-neutral-700">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-block px-1.5 py-0.5 rounded text-[11px] font-semibold border ${
                            r.occupancyType === 'Landlord'
                              ? 'bg-[#F6F9F7] text-[#0F3D2E] border-[#0F3D2E]/30'
                              : 'bg-neutral-100 text-neutral-700 border-neutral-200'
                          }`}
                        >
                          {r.occupancyType || 'Not specified'}
                        </span>
                        <span className="font-medium text-neutral-800">
                          {r.apartmentType || '—'}
                        </span>
                      </div>
                      <p className="text-[11px] text-neutral-500 mt-1">
                        Occupants: {r.householdSize || Math.max(1, 1 + (r.householdMembers?.length || 0))}
                        {r.householdMembers && r.householdMembers.length > 0
                          ? ` (${r.householdMembers.join(', ')})`
                          : ''}
                      </p>
                    </td>
                    <td className="py-3 px-4 font-mono-num text-xs text-neutral-700 whitespace-nowrap">
                      {r.phone}
                    </td>
                    <td className="py-3 px-4 font-mono-num text-xs text-neutral-600 whitespace-nowrap">
                      {formatDateDisplay(r.dateRegistered)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          disabled={approvalBusyId === r.id}
                          onClick={() => handleApprovalAction(r.id, 'approved')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F3D2E] hover:bg-[#14532D] rounded-lg disabled:opacity-50 cursor-pointer whitespace-nowrap"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={approvalBusyId === r.id}
                          onClick={() => handleApprovalAction(r.id, 'rejected')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg disabled:opacity-50 cursor-pointer whitespace-nowrap"
                        >
                          Decline
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Search Bar & Landlord/Tenant Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name, house number, apartment type, or phone..."
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
          />
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-neutral-100 rounded-lg self-start sm:self-auto">
          {(['ALL', 'Landlord', 'Tenant'] as const).map((filterVal) => (
            <button
              key={filterVal}
              type="button"
              onClick={() => setOccupancyFilter(filterVal)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                occupancyFilter === filterVal
                  ? 'bg-white text-neutral-900 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              {filterVal === 'ALL'
                ? `All (${approvedResidents.length})`
                : filterVal === 'Landlord'
                ? `Landlords (${landlordCount})`
                : `Tenants (${tenantCount})`}
            </button>
          ))}
        </div>
      </div>

      {/* Residents Directory */}
      {filteredResidents.length === 0 ? (
        <div className="bg-white border border-neutral-200 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm font-medium text-neutral-900">
            {approvedResidents.length === 0
              ? 'No approved residents yet'
              : 'No matching residents found'}
          </p>
          <p className="text-xs text-neutral-500">
            {approvedResidents.length === 0
              ? 'Register your first estate resident or approve a pending self-registration above.'
              : 'Try searching with a different name, house number, or phone number.'}
          </p>
          {approvedResidents.length === 0 && (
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
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="font-medium text-neutral-900">{r.fullName}</p>
                          <span
                            className={`inline-block px-1.5 py-0.5 rounded text-[11px] font-semibold border ${
                              r.occupancyType === 'Landlord'
                                ? 'bg-[#F6F9F7] text-[#0F3D2E] border-[#0F3D2E]/30'
                                : 'bg-neutral-100 text-neutral-700 border-neutral-200'
                            }`}
                          >
                            {r.occupancyType || 'Tenant'}
                          </span>
                        </div>
                        <p className="text-xs text-neutral-500 mt-0.5">
                          {r.householdSize ? `${r.householdSize} occupants` : '1 occupant'}
                          {r.email ? ` · ${r.email}` : ''}
                        </p>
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
                        {r.selfRegistered && (
                          <span className="block font-sans text-[11px] text-[#0F3D2E] mt-0.5">
                            Self-registered
                          </span>
                        )}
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

      {/* Declined Self-Registrations */}
      {rejectedResidents.length > 0 && (
        <section className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-neutral-200 bg-neutral-50 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-neutral-700">
              Declined Registrations ({rejectedResidents.length})
            </h2>
          </div>
          <div className="divide-y divide-neutral-100 text-xs">
            {rejectedResidents.map((r) => (
              <div
                key={r.id}
                className="px-5 py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <p className="font-medium text-neutral-900">
                    {r.fullName} · {r.houseNumber} ({r.blockStreet})
                  </p>
                  <p className="text-neutral-500">
                    {r.phone} {r.email ? `· ${r.email}` : ''}
                  </p>
                </div>
                <div className="inline-flex items-center gap-3">
                  <button
                    type="button"
                    disabled={approvalBusyId === r.id}
                    onClick={() => handleApprovalAction(r.id, 'approved')}
                    className="font-medium text-[#0F3D2E] hover:underline cursor-pointer disabled:opacity-50"
                  >
                    Approve Instead
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDeletingResident(r);
                      setDeleteReason('');
                      setDeleteError(null);
                    }}
                    className="font-medium text-red-700 hover:underline cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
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

              <HouseholdDetailsFields
                occupancyType={formState.occupancyType || 'Tenant'}
                onOccupancyTypeChange={(next) =>
                  setFormState({ ...formState, occupancyType: next })
                }
                householdSize={formState.householdSize || 1}
                onHouseholdSizeChange={(next) =>
                  setFormState({ ...formState, householdSize: next })
                }
                householdMembers={formState.householdMembers || []}
                onHouseholdMembersChange={(next) =>
                  setFormState({ ...formState, householdMembers: next })
                }
              />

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
                  {historyResident.occupancyType ? `${historyResident.occupancyType} · ` : ''}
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
              {(historyResident.occupancyType ||
                historyResident.householdSize ||
                (historyResident.householdMembers && historyResident.householdMembers.length > 0)) && (
                <div className="p-3.5 bg-[#F6F9F7] border border-neutral-200 rounded-lg text-xs space-y-1">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-neutral-700">
                    <span>
                      Residency:{' '}
                      <strong className="text-neutral-900">
                        {historyResident.occupancyType || 'Not specified'}
                      </strong>
                    </span>
                    <span>
                      Household Occupants:{' '}
                      <strong className="font-mono-num text-neutral-900">
                        {historyResident.householdSize ||
                          Math.max(1, 1 + (historyResident.householdMembers?.length || 0))}
                      </strong>
                    </span>
                  </div>
                  {historyResident.householdMembers && historyResident.householdMembers.length > 0 && (
                    <p className="text-neutral-600">
                      Members: {historyResident.householdMembers.join(', ')}
                    </p>
                  )}
                </div>
              )}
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
