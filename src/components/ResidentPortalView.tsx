import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Edit2,
  FileImage,
  Home,
  LogOut,
  Plus,
  Receipt,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { User } from '../lib/firebase';
import type {
  EstateSettings,
  PaymentCategory,
  PaymentMethod,
  PaymentRecord,
  PaymentSubmission,
  PublicRegistrationConfig,
  Resident,
} from '../types/estate';
import {
  deleteResidentPaymentSubmission,
  submitResidentPayment,
  subscribeResidentApprovedPayments,
  subscribeResidentPaymentSubmissions,
  updateResidentPaymentSubmission,
  uploadTransferReceipt,
} from '../lib/estateService';
import {
  prepareTransferReceiptFile,
  type PreparedTransferReceipt,
} from '../lib/receiptUpload';
import {
  computeResidentSummaries,
  DEFAULT_ESTATE_SETTINGS,
  FIELD_LIMITS,
  formatDateDisplay,
  formatNaira,
  getTodayISODate,
} from '../lib/formatters';
import { getDefaultPeriodForCategory, PaymentPeriodSelect } from './PaymentPeriodSelect';
import { ReceiptModal } from './ReceiptModal';
import {
  TransferReceiptModal,
  type TransferReceiptTarget,
} from './TransferReceiptModal';

interface ResidentPortalViewProps {
  resident: Resident;
  user: User;
  config: PublicRegistrationConfig;
  onSignOut: () => void;
}

export function ResidentPortalView({
  resident,
  user,
  config,
  onSignOut,
}: ResidentPortalViewProps) {
  const [approvedPayments, setApprovedPayments] = useState<PaymentRecord[]>([]);
  const [submissions, setSubmissions] = useState<PaymentSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeReceipt, setActiveReceipt] = useState<PaymentRecord | null>(null);
  const [activeTransferReceipt, setActiveTransferReceipt] =
    useState<TransferReceiptTarget | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingSubmission, setEditingSubmission] = useState<PaymentSubmission | null>(null);
  const [updatingPayment, setUpdatingPayment] = useState<PaymentRecord | null>(null);

  const [category, setCategory] = useState<PaymentCategory>('Security Dues');
  const [amount, setAmount] = useState<string>(String(config.securityDuesTarget || ''));
  const [paymentDate, setPaymentDate] = useState<string>(getTodayISODate());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Bank Transfer');
  const [transactionRef, setTransactionRef] = useState('');
  const [paymentPeriod, setPaymentPeriod] = useState<string>(() =>
    getDefaultPeriodForCategory('Security Dues', getTodayISODate(), config.activePeriod)
  );
  const [remarks, setRemarks] = useState('');
  const [pendingReceiptFile, setPendingReceiptFile] =
    useState<PreparedTransferReceipt | null>(null);
  const [preparingFile, setPreparingFile] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [withdrawingId, setWithdrawingId] = useState<string | null>(null);

  useEffect(() => {
    let paymentsLoaded = false;
    let submissionsLoaded = false;

    const markReady = () => {
      if (paymentsLoaded && submissionsLoaded) {
        setLoading(false);
      }
    };

    const unsubPayments = subscribeResidentApprovedPayments(user.uid, (list) => {
      setApprovedPayments(list);
      paymentsLoaded = true;
      markReady();
    });

    const unsubSubmissions = subscribeResidentPaymentSubmissions(user.uid, (list) => {
      setSubmissions(list);
      submissionsLoaded = true;
      markReady();
    });

    return () => {
      unsubPayments();
      unsubSubmissions();
    };
  }, [user.uid]);

  const publishedSettings: EstateSettings = useMemo(
    () => ({
      estateName: config.estateName || DEFAULT_ESTATE_SETTINGS.estateName,
      estateAddress: config.estateAddress ?? DEFAULT_ESTATE_SETTINGS.estateAddress,
      activePeriod: config.activePeriod || DEFAULT_ESTATE_SETTINGS.activePeriod,
      securityDuesTarget:
        config.securityDuesTarget ?? DEFAULT_ESTATE_SETTINGS.securityDuesTarget,
      developmentFeeTarget:
        config.developmentFeeTarget ?? DEFAULT_ESTATE_SETTINGS.developmentFeeTarget,
      roadLevyTarget: config.roadLevyTarget ?? DEFAULT_ESTATE_SETTINGS.roadLevyTarget,
      receiptPrefix: config.receiptPrefix || DEFAULT_ESTATE_SETTINGS.receiptPrefix,
    }),
    [config]
  );

  const summary = useMemo(() => {
    const list = computeResidentSummaries([resident], approvedPayments, publishedSettings);
    return list[0];
  }, [resident, approvedPayments, publishedSettings]);

  const pendingSubmissionsCount = submissions.filter((s) => s.status === 'pending').length;

  const getTargetForCategory = (cat: PaymentCategory) => {
    if (cat === 'Security Dues') return publishedSettings.securityDuesTarget;
    if (cat === 'Development Fee') return publishedSettings.developmentFeeTarget;
    return publishedSettings.roadLevyTarget;
  };

  const getBalanceForCategory = (cat: PaymentCategory) => {
    if (!summary) return getTargetForCategory(cat);
    if (cat === 'Security Dues') return summary.securityBalance;
    if (cat === 'Development Fee') return summary.developmentBalance;
    return summary.roadLevyBalance;
  };

  const openNewPaymentModal = () => {
    setEditingSubmission(null);
    setUpdatingPayment(null);
    const defaultCat: PaymentCategory = 'Security Dues';
    const today = getTodayISODate();
    const bal = getBalanceForCategory(defaultCat);
    setCategory(defaultCat);
    setAmount(String(bal > 0 ? bal : getTargetForCategory(defaultCat)));
    setPaymentDate(today);
    setPaymentMethod('Bank Transfer');
    setTransactionRef('');
    setPaymentPeriod(
      getDefaultPeriodForCategory(defaultCat, today, publishedSettings.activePeriod)
    );
    setRemarks('');
    setPendingReceiptFile(null);
    setFormError(null);
    setFormOpen(true);
  };

  const openEditSubmissionModal = (sub: PaymentSubmission) => {
    setEditingSubmission(sub);
    setUpdatingPayment(null);
    setCategory(sub.category);
    setAmount(String(sub.amount));
    setPaymentDate(sub.paymentDate);
    setPaymentMethod(sub.paymentMethod);
    setTransactionRef(sub.transactionRef);
    setPaymentPeriod(sub.paymentPeriod);
    setRemarks(sub.remarks);
    setPendingReceiptFile(null);
    setFormError(null);
    setFormOpen(true);
  };

  const openUpdateApprovedModal = (payment: PaymentRecord) => {
    setEditingSubmission(null);
    setUpdatingPayment(payment);
    setCategory(payment.category);
    setAmount(String(payment.amount));
    setPaymentDate(payment.paymentDate);
    setPaymentMethod(payment.paymentMethod);
    setTransactionRef(payment.transactionRef);
    setPaymentPeriod(payment.paymentPeriod);
    setRemarks(payment.remarks);
    setPendingReceiptFile(null);
    setFormError(null);
    setFormOpen(true);
  };

  const handleReceiptFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setFormError(null);
    setPreparingFile(true);
    try {
      const prepared = await prepareTransferReceiptFile(file);
      setPendingReceiptFile(prepared);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to process selected receipt file.'
      );
    } finally {
      setPreparingFile(false);
    }
  };

  const handleCategoryChange = (nextCategory: PaymentCategory) => {
    setCategory(nextCategory);
    setPaymentPeriod(
      getDefaultPeriodForCategory(nextCategory, paymentDate, publishedSettings.activePeriod)
    );
    if (!editingSubmission && !updatingPayment) {
      const bal = getBalanceForCategory(nextCategory);
      setAmount(String(bal > 0 ? bal : getTargetForCategory(nextCategory)));
    }
  };

  const handleFormSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setFormError('Please enter a valid payment amount greater than ₦0.');
      return;
    }
    if (numericAmount > FIELD_LIMITS.maxAmount) {
      setFormError('Payment amount exceeds maximum allowed limit.');
      return;
    }
    if (!paymentPeriod.trim()) {
      setFormError('Payment period is required.');
      return;
    }

    setFormError(null);
    setSubmitting(true);
    try {
      let uploadedMeta:
        | { transferReceiptId: string; transferReceiptName: string }
        | undefined;
      if (pendingReceiptFile) {
        uploadedMeta = await uploadTransferReceipt(resident, pendingReceiptFile, user);
      }

      if (editingSubmission) {
        await updateResidentPaymentSubmission(editingSubmission.id, {
          category,
          amount: numericAmount,
          paymentDate,
          paymentMethod,
          transactionRef,
          paymentPeriod,
          remarks,
          ...(uploadedMeta || {}),
        });
        setBannerMsg(
          'Your payment submission was updated and sent for administrator approval.'
        );
      } else {
        await submitResidentPayment(
          {
            resident,
            category,
            amount: numericAmount,
            paymentDate,
            paymentMethod,
            transactionRef,
            paymentPeriod,
            remarks,
            ...(updatingPayment ? { replacesPaymentId: updatingPayment.id } : {}),
            ...(uploadedMeta || {}),
          },
          user
        );
        setBannerMsg(
          updatingPayment
            ? `Your update request for receipt ${updatingPayment.receiptNumber} has been submitted for administrator approval.`
            : uploadedMeta
            ? 'Your payment details and uploaded transfer receipt have been sent for administrator approval.'
            : 'Your payment submission has been received and is awaiting administrator approval.'
        );
      }
      setPendingReceiptFile(null);
      setFormOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to submit payment.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdrawSubmission = async (subId: string) => {
    setWithdrawingId(subId);
    try {
      await deleteResidentPaymentSubmission(subId);
      setBannerMsg('Payment submission withdrawn.');
    } finally {
      setWithdrawingId(null);
    }
  };

  const statusColor =
    summary?.status === 'Paid'
      ? 'text-emerald-700'
      : summary?.status === 'Partially Paid'
      ? 'text-amber-700'
      : 'text-red-700';

  return (
    <div className="min-h-screen bg-[#F9FAF9] text-neutral-900 flex flex-col">
      {/* Top Header */}
      <header className="bg-white border-b border-neutral-200 px-4 sm:px-6 py-3.5 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#0F3D2E] flex items-center justify-center text-[#D4AF37] shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="font-display font-bold text-sm text-neutral-900 truncate">
                {publishedSettings.estateName}
              </p>
              <p className="text-xs text-neutral-500 truncate">
                Resident Portal · {resident.houseNumber}, {resident.blockStreet}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={openNewPaymentModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F3D2E] hover:bg-[#14532D] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload Transfer Receipt
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-8">
        {/* Welcome & Account Strip */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-neutral-200">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F3D2E]">
              <Home className="w-3.5 h-3.5" />
              <span>Approved Household Account</span>
            </div>
            <h1 className="text-2xl font-bold text-neutral-900 tracking-tight mt-0.5">
              Welcome, {resident.fullName}
            </h1>
            <div className="flex flex-wrap items-center gap-2 mt-0.5">
              {resident.occupancyType && (
                <span
                  className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold border ${
                    resident.occupancyType === 'Landlord'
                      ? 'bg-[#F6F9F7] text-[#0F3D2E] border-[#0F3D2E]/30'
                      : 'bg-neutral-100 text-neutral-700 border-neutral-200'
                  }`}
                >
                  {resident.occupancyType === 'Landlord'
                    ? 'Landlord (Property Owner)'
                    : 'Tenant (Renting Occupant)'}
                </span>
              )}
              <p className="text-sm text-neutral-600">
                {resident.houseNumber} · {resident.blockStreet}
                {resident.apartmentType ? ` · ${resident.apartmentType}` : ''} · Active Period:{' '}
                <span className="font-medium text-neutral-900">
                  {publishedSettings.activePeriod}
                </span>
              </p>
            </div>
            {(resident.householdSize || (resident.householdMembers && resident.householdMembers.length > 0)) && (
              <p className="text-xs text-neutral-500 mt-1">
                Household Occupants:{' '}
                <span className="font-mono-num font-medium text-neutral-800">
                  {resident.householdSize || Math.max(1, 1 + (resident.householdMembers?.length || 0))}
                </span>
                {resident.householdMembers && resident.householdMembers.length > 0
                  ? ` · Members: ${resident.householdMembers.join(', ')}`
                  : ''}
              </p>
            )}
          </div>
          <div className="text-left sm:text-right">
            <p className="text-xs text-neutral-500">Account Standing</p>
            <p className={`text-lg font-bold ${statusColor}`}>
              {summary?.status || 'Outstanding'}
            </p>
          </div>
        </div>

        {bannerMsg && (
          <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 text-sm text-emerald-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>{bannerMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setBannerMsg(null)}
              className="p-1 text-emerald-700 hover:text-emerald-950 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="h-28 bg-neutral-100 rounded-xl animate-pulse" />
            ))}
          </div>
        ) : (
          <>
            {/* Personal Dashboard KPIs */}
            <section aria-label="Personal dues summary" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-1.5">
                <p className="text-sm text-neutral-500 font-medium">Total Approved Paid</p>
                <p className="text-3xl font-bold text-[#0F3D2E] font-mono-num">
                  {formatNaira(summary?.totalPaid || 0)}
                </p>
                <p className="text-xs text-neutral-500">
                  Across {approvedPayments.length} verified{' '}
                  {approvedPayments.length === 1 ? 'receipt' : 'receipts'}
                </p>
              </div>

              <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-1.5">
                <p className="text-sm text-neutral-500 font-medium">Security Dues Paid</p>
                <p className="text-3xl font-bold text-[#0F3D2E] font-mono-num">
                  {formatNaira(summary?.securityPaid || 0)}
                </p>
                <p className="text-xs text-neutral-500 font-mono-num">
                  Target: {formatNaira(publishedSettings.securityDuesTarget)} · Bal:{' '}
                  {formatNaira(summary?.securityBalance || 0)}
                </p>
              </div>

              <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-1.5">
                <p className="text-sm text-neutral-500 font-medium">Development Fee Paid</p>
                <p className="text-3xl font-bold text-[#0F3D2E] font-mono-num">
                  {formatNaira(summary?.developmentPaid || 0)}
                </p>
                <p className="text-xs text-neutral-500 font-mono-num">
                  Target: {formatNaira(publishedSettings.developmentFeeTarget)} · Bal:{' '}
                  {formatNaira(summary?.developmentBalance || 0)}
                </p>
              </div>

              <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-1.5">
                <p className="text-sm text-neutral-500 font-medium">Road Levy Paid</p>
                <p className="text-3xl font-bold text-[#0F3D2E] font-mono-num">
                  {formatNaira(summary?.roadLevyPaid || 0)}
                </p>
                <p className="text-xs text-neutral-500 font-mono-num">
                  Target: {formatNaira(publishedSettings.roadLevyTarget)} · Bal:{' '}
                  {formatNaira(summary?.roadLevyBalance || 0)}
                </p>
              </div>

              <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-1.5">
                <p className="text-sm text-neutral-500 font-medium">Total Outstanding Balance</p>
                <p className="text-3xl font-bold text-amber-700 font-mono-num">
                  {formatNaira(summary?.totalBalance || 0)}
                </p>
                <p className="text-xs text-neutral-500">
                  {summary?.securityPaidMonths.length
                    ? `Security months covered: ${summary.securityPaidMonths.join(', ')}`
                    : 'No security dues months verified yet'}
                </p>
              </div>

              <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-1.5">
                <p className="text-sm text-neutral-500 font-medium">Pending Admin Approval</p>
                <p className="text-3xl font-bold text-neutral-900 font-mono-num">
                  {pendingSubmissionsCount}
                </p>
                <p className="text-xs text-neutral-500">
                  Submitted payments or edits awaiting verification
                </p>
              </div>
            </section>

            {/* Submitted Payments & Approval Queue */}
            <section className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-neutral-900">
                    Your Payment Submissions &amp; Uploaded Transfer Receipts
                  </h2>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    Upload your bank transfer receipt or submit payment updates. Estate administration can view your uploaded receipt immediately before approving.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openNewPaymentModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F3D2E] hover:bg-[#14532D] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Submit &amp; Upload Receipt
                </button>
              </div>

              {submissions.length === 0 ? (
                <div className="p-8 text-center text-sm text-neutral-500">
                  You have not submitted any payment updates yet. Click &ldquo;Submit New Payment&rdquo; to log a transfer, POS, or cash payment for approval.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-neutral-50 border-b border-neutral-200 text-xs font-medium text-neutral-500">
                        <th className="py-3 px-4">Type</th>
                        <th className="py-3 px-4">Category</th>
                        <th className="py-3 px-4">Month / Period</th>
                        <th className="py-3 px-4">Date</th>
                        <th className="py-3 px-4 text-right">Amount</th>
                        <th className="py-3 px-4">Approval Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100 text-sm">
                      {submissions.map((sub) => {
                        const statusText =
                          sub.status === 'approved'
                            ? 'Approved'
                            : sub.status === 'rejected'
                            ? 'Declined'
                            : 'Pending Approval';
                        const statusClass =
                          sub.status === 'approved'
                            ? 'text-emerald-700'
                            : sub.status === 'rejected'
                            ? 'text-red-700'
                            : 'text-amber-700';
                        const matchedApproved = sub.approvedPaymentId
                          ? approvedPayments.find((p) => p.id === sub.approvedPaymentId)
                          : undefined;

                        return (
                          <tr key={sub.id} className="hover:bg-neutral-50/70">
                            <td className="py-3 px-4 text-xs font-medium text-neutral-800 whitespace-nowrap">
                              {sub.replacesPaymentId ? 'Payment Update' : 'New Payment'}
                            </td>
                            <td className="py-3 px-4 text-neutral-800 whitespace-nowrap">
                              {sub.category}
                            </td>
                            <td className="py-3 px-4 text-xs text-neutral-600">
                              {sub.paymentPeriod}
                            </td>
                            <td className="py-3 px-4 font-mono-num text-xs text-neutral-600 whitespace-nowrap">
                              {formatDateDisplay(sub.paymentDate)}
                            </td>
                            <td className="py-3 px-4 font-mono-num font-semibold text-[#0F3D2E] text-right whitespace-nowrap">
                              {formatNaira(sub.amount)}
                            </td>
                            <td className="py-3 px-4 text-xs">
                              <span className={`font-semibold whitespace-nowrap ${statusClass}`}>
                                {statusText}
                              </span>
                              {sub.approvedReceiptNumber && (
                                <span className="block font-mono-num text-[11px] text-neutral-500 mt-0.5">
                                  Receipt: {sub.approvedReceiptNumber}
                                </span>
                              )}
                              {sub.adminNote && (
                                <span className="block text-[11px] text-neutral-600 mt-0.5">
                                  Note: {sub.adminNote}
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-3">
                                {sub.transferReceiptId && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setActiveTransferReceipt({
                                        receiptId: sub.transferReceiptId!,
                                        fileName: sub.transferReceiptName,
                                        residentName: sub.residentName,
                                        houseNumber: sub.houseNumber,
                                        amount: sub.amount,
                                        category: sub.category,
                                        paymentPeriod: sub.paymentPeriod,
                                        paymentDate: sub.paymentDate,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 text-xs font-medium text-[#0F3D2E] hover:underline cursor-pointer"
                                  >
                                    <FileImage className="w-3.5 h-3.5" />
                                    Transfer Proof
                                  </button>
                                )}
                                {sub.status !== 'approved' ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => openEditSubmissionModal(sub)}
                                      className="inline-flex items-center gap-1 text-xs font-medium text-[#0F3D2E] hover:underline cursor-pointer"
                                    >
                                      <Edit2 className="w-3.5 h-3.5" />
                                      {sub.status === 'rejected' ? 'Edit & Resubmit' : 'Edit'}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={withdrawingId === sub.id}
                                      onClick={() => handleWithdrawSubmission(sub.id)}
                                      className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:underline cursor-pointer disabled:opacity-50"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      Withdraw
                                    </button>
                                  </>
                                ) : matchedApproved ? (
                                  <button
                                    type="button"
                                    onClick={() => setActiveReceipt(matchedApproved)}
                                    className="inline-flex items-center gap-1 text-xs font-medium text-[#0F3D2E] hover:underline cursor-pointer"
                                  >
                                    <Receipt className="w-3.5 h-3.5" />
                                    Official Receipt
                                  </button>
                                ) : (
                                  <span className="text-xs text-neutral-400">Verified</span>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Approved Payments & Official Receipts */}
            <section className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-neutral-900">
                    Approved Payments & Official Receipts
                  </h2>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    Generate, print, or download PDF receipts for verified payments, or request an update for admin review.
                  </p>
                </div>
                <span className="text-xs font-mono-num text-neutral-500">
                  {approvedPayments.length} verified
                </span>
              </div>

              {approvedPayments.length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <Clock className="w-7 h-7 text-neutral-300 mx-auto" />
                  <p className="text-sm font-medium text-neutral-900">
                    No approved payments recorded yet
                  </p>
                  <p className="text-xs text-neutral-500">
                    Once estate management records or approves your payment, your official receipt will appear here.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-neutral-50 border-b border-neutral-200 text-xs font-medium text-neutral-500">
                        <th className="py-3 px-4">Receipt No.</th>
                        <th className="py-3 px-4">Category</th>
                        <th className="py-3 px-4">Month / Period</th>
                        <th className="py-3 px-4">Payment Date</th>
                        <th className="py-3 px-4">Method & Ref</th>
                        <th className="py-3 px-4 text-right">Amount</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100 text-sm">
                      {approvedPayments.map((p) => (
                        <tr key={p.id} className="hover:bg-neutral-50/70">
                          <td className="py-3 px-4 font-mono-num text-xs font-semibold text-neutral-800 whitespace-nowrap">
                            {p.receiptNumber}
                          </td>
                          <td className="py-3 px-4 text-neutral-800 whitespace-nowrap">
                            {p.category}
                          </td>
                          <td className="py-3 px-4 text-xs text-neutral-600">{p.paymentPeriod}</td>
                          <td className="py-3 px-4 font-mono-num text-xs text-neutral-600 whitespace-nowrap">
                            {formatDateDisplay(p.paymentDate)}
                          </td>
                          <td className="py-3 px-4 text-xs">
                            <p className="text-neutral-800">{p.paymentMethod}</p>
                            {p.transactionRef && (
                              <p className="font-mono-num text-neutral-500">{p.transactionRef}</p>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono-num font-semibold text-[#0F3D2E] text-right whitespace-nowrap">
                            {formatNaira(p.amount)}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-3">
                              {p.transferReceiptId && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setActiveTransferReceipt({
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
                                onClick={() => setActiveReceipt(p)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F3D2E] hover:underline cursor-pointer"
                              >
                                <Receipt className="w-3.5 h-3.5" />
                                Generate Receipt
                              </button>
                              <button
                                type="button"
                                onClick={() => openUpdateApprovedModal(p)}
                                className="inline-flex items-center gap-1 text-xs font-medium text-neutral-600 hover:text-neutral-950 cursor-pointer"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                                Request Update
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
          </>
        )}
      </main>

      <footer className="max-w-6xl w-full mx-auto px-4 py-5 text-xs text-neutral-400 text-center">
        {publishedSettings.estateName} · Resident Self-Service Portal
      </footer>

      {/* Submit / Update Payment Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-neutral-200 rounded-xl max-w-xl w-full overflow-hidden my-auto">
            <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-neutral-900">
                  {editingSubmission
                    ? 'Edit Pending Payment Submission'
                    : updatingPayment
                    ? `Request Update · ${updatingPayment.receiptNumber}`
                    : 'Submit Payment for Admin Approval'}
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  All submissions require estate administrator verification before receipts update.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="p-1.5 text-neutral-500 hover:text-neutral-900 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="p-6 space-y-4">
              {updatingPayment && (
                <div className="p-3 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg">
                  Requesting correction to verified receipt{' '}
                  <span className="font-mono-num font-semibold">
                    {updatingPayment.receiptNumber}
                  </span>{' '}
                  (currently {formatNaira(updatingPayment.amount)} for {updatingPayment.category}).
                </div>
              )}

              {formError && (
                <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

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
                      <span className="block text-xs font-semibold whitespace-nowrap">
                        {item.id}
                      </span>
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Amount Paid (₦) *
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={FIELD_LIMITS.maxAmount}
                    step="any"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm font-mono-num border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Payment Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm font-mono-num border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  {category === 'Security Dues'
                    ? 'Payment Months (Select One or More) *'
                    : category === 'Development Fee'
                    ? 'Payment Schedule (One-Off)'
                    : 'Payment Period (Annually) *'}
                </label>
                <PaymentPeriodSelect
                  key={category}
                  mode={
                    category === 'Security Dues'
                      ? 'monthly'
                      : category === 'Development Fee'
                      ? 'one-off'
                      : 'annual'
                  }
                  value={paymentPeriod}
                  onChange={setPaymentPeriod}
                  activePeriod={publishedSettings.activePeriod}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Payment Method *
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3.5 py-2 text-sm bg-white border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
                  >
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cash">Cash</option>
                    <option value="POS">POS</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Transaction Reference (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.transactionRefMax}
                    value={transactionRef}
                    onChange={(e) => setTransactionRef(e.target.value)}
                    placeholder="e.g. NIP-094823110"
                    className="w-full px-3.5 py-2 text-sm font-mono-num border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                  Upload Transfer Receipt / Proof of Payment (PNG, JPG, WEBP, or PDF)
                </label>

                {editingSubmission?.transferReceiptId && !pendingReceiptFile && (
                  <div className="mb-2 p-2.5 bg-[#F6F9F7] border border-neutral-200 rounded-lg flex items-center justify-between gap-3 text-xs">
                    <span className="text-neutral-700 truncate">
                      Currently attached:{' '}
                      <strong className="text-neutral-900">
                        {editingSubmission.transferReceiptName || 'Transfer Receipt'}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setActiveTransferReceipt({
                          receiptId: editingSubmission.transferReceiptId!,
                          fileName: editingSubmission.transferReceiptName,
                          residentName: editingSubmission.residentName,
                          houseNumber: editingSubmission.houseNumber,
                          amount: editingSubmission.amount,
                          category: editingSubmission.category,
                          paymentPeriod: editingSubmission.paymentPeriod,
                        })
                      }
                      className="font-semibold text-[#0F3D2E] hover:underline whitespace-nowrap cursor-pointer"
                    >
                      View Current
                    </button>
                  </div>
                )}

                {pendingReceiptFile ? (
                  <div className="p-3 bg-[#F6F9F7] border border-[#0F3D2E]/30 rounded-lg flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {pendingReceiptFile.mimeType !== 'application/pdf' ? (
                        <img
                          src={pendingReceiptFile.dataUrl}
                          alt="Transfer receipt preview"
                          className="w-12 h-12 rounded object-cover border border-neutral-200 shrink-0 bg-white"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded bg-white border border-neutral-200 flex items-center justify-center text-[#0F3D2E] shrink-0">
                          <FileImage className="w-5 h-5" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-neutral-900 truncate">
                          {pendingReceiptFile.fileName}
                        </p>
                        <p className="text-[11px] text-neutral-500 font-mono-num">
                          Ready to upload ({pendingReceiptFile.sizeKB} KB)
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPendingReceiptFile(null)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 rounded-md cursor-pointer whitespace-nowrap"
                    >
                      <X className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  </div>
                ) : (
                  <label className="flex flex-col items-center justify-center gap-1.5 px-4 py-4 border border-dashed border-neutral-300 hover:border-[#0F3D2E] rounded-lg bg-neutral-50/70 hover:bg-[#F6F9F7] transition-colors cursor-pointer text-center">
                    <Upload className="w-5 h-5 text-[#0F3D2E]" />
                    <span className="text-xs font-medium text-neutral-800">
                      {preparingFile
                        ? 'Preparing receipt image...'
                        : 'Click to upload transfer receipt screenshot or PDF'}
                    </span>
                    <span className="text-[11px] text-neutral-500">
                      Visible to estate administration for faster verification
                    </span>
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      className="hidden"
                      onChange={(e) => {
                        const chosen = e.target.files?.[0];
                        void handleReceiptFileSelected(chosen);
                        e.target.value = '';
                      }}
                    />
                  </label>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Remarks / Transfer Narration (Optional)
                </label>
                <textarea
                  rows={2}
                  maxLength={FIELD_LIMITS.remarksMax}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Share sender bank name or details to help estate management verify faster..."
                  className="w-full px-3.5 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-3 border-t border-neutral-100">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-100 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || preparingFile}
                  className="px-5 py-2 text-sm font-semibold text-white bg-[#0F3D2E] hover:bg-[#14532D] rounded-lg transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {submitting
                    ? 'Submitting...'
                    : editingSubmission
                    ? 'Save & Resubmit'
                    : updatingPayment
                    ? 'Submit Update for Approval'
                    : 'Submit for Approval'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Official Receipt Modal (View / Print / PDF Download) */}
      <ReceiptModal
        payment={activeReceipt}
        settings={publishedSettings}
        onClose={() => setActiveReceipt(null)}
      />

      {/* Uploaded Transfer Receipt Preview Modal */}
      <TransferReceiptModal
        target={activeTransferReceipt}
        onClose={() => setActiveTransferReceipt(null)}
      />
    </div>
  );
}
