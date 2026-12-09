import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  AdminInvite,
  AdminUser,
  AuditLogEntry,
  EstateSettings,
  PaymentRecord,
  PaymentSubmission,
  Resident,
} from '../types/estate';
import type { User } from '../lib/firebase';
import {
  addAdminInvite,
  BOOTSTRAPPED_ADMIN_EMAIL,
  clearAllEstateRecords,
  FIREBASE_CONSOLE_DATA_URL,
  identifyDemoRecords,
  removeAdminInvite,
  saveEstateSettings,
} from '../lib/estateService';
import { FIELD_LIMITS, formatTimestampDisplay, getTodayISODate } from '../lib/formatters';
import { downloadJsonBackup, exportToCsv } from '../lib/exportUtils';
import { PaymentPeriodSelect } from './PaymentPeriodSelect';
import { ResidentSelfRegisterForm } from './ResidentSelfRegisterForm';

interface SettingsViewProps {
  settings: EstateSettings;
  residents: Resident[];
  payments: PaymentRecord[];
  submissions?: PaymentSubmission[];
  auditLogs: AuditLogEntry[];
  admins: AdminUser[];
  invites: AdminInvite[];
  user: User;
  clearingDemo?: boolean;
  onClearDemoRecords?: () => Promise<void> | void;
}

export function SettingsView({
  settings,
  residents,
  payments,
  submissions = [],
  auditLogs,
  admins,
  invites,
  user,
  clearingDemo = false,
  onClearDemoRecords,
}: SettingsViewProps) {
  const [form, setForm] = useState<EstateSettings>(settings);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsSaved, setSettingsSaved] = useState(false);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviting, setInviting] = useState(false);

  const [savingSelfReg, setSavingSelfReg] = useState(false);
  const [selfRegSaved, setSelfRegSaved] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const [confirmClearDemo, setConfirmClearDemo] = useState(false);
  const [cleanupNotice, setCleanupNotice] = useState<string | null>(null);
  const [cleanupError, setCleanupError] = useState<string | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetPhrase, setResetPhrase] = useState('');
  const [resettingAll, setResettingAll] = useState(false);

  const demoMatch = useMemo(
    () => identifyDemoRecords(residents, payments, submissions),
    [residents, payments, submissions]
  );
  const hasDemoRecords =
    demoMatch.demoResidents.length > 0 ||
    demoMatch.demoPayments.length > 0 ||
    demoMatch.demoSubmissions.length > 0;

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const selfRegistrationLink =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?register=resident`
      : '/?register=resident';

  const handleSaveSelfRegistration = async (nextForm: EstateSettings) => {
    setSavingSelfReg(true);
    setSelfRegSaved(false);
    try {
      await saveEstateSettings(nextForm);
      setSelfRegSaved(true);
      setTimeout(() => setSelfRegSaved(false), 3000);
    } finally {
      setSavingSelfReg(false);
    }
  };

  const handleCopyRegistrationLink = async () => {
    try {
      await navigator.clipboard.writeText(selfRegistrationLink);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2500);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsSaved(false);
    try {
      await saveEstateSettings(form);
      setSettingsSaved(true);
      setTimeout(() => setSettingsSaved(false), 3000);
    } finally {
      setSavingSettings(false);
    }
  };

  const handleAddInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setInviting(true);
    try {
      await addAdminInvite(inviteEmail, user);
      setInviteEmail('');
    } finally {
      setInviting(false);
    }
  };

  const handleFullJsonBackup = () => {
    downloadJsonBackup(`estate_backup_${getTodayISODate()}.json`, {
      exportedAt: new Date().toISOString(),
      exportedBy: user.email,
      settings,
      residents,
      payments,
      auditLogs,
    });
  };

  const handleExportAllPaymentsCsv = () => {
    exportToCsv(
      `estate_all_payments_${getTodayISODate()}.csv`,
      [
        'Receipt Number',
        'Resident Name',
        'House Number',
        'Block/Street',
        'Category',
        'Amount (NGN)',
        'Payment Date',
        'Method',
        'Transaction Ref',
        'Period',
        'Remarks',
        'Recorded By',
      ],
      payments.map((p) => [
        p.receiptNumber,
        p.residentName,
        p.houseNumber,
        p.blockStreet,
        p.category,
        p.amount,
        p.paymentDate,
        p.paymentMethod,
        p.transactionRef,
        p.paymentPeriod,
        p.remarks,
        p.recordedByEmail,
      ])
    );
  };

  return (
    <div className="space-y-8 max-w-4xl">
      <div className="pb-4 border-b border-neutral-200">
        <h1 className="text-2xl font-bold text-neutral-900 tracking-tight">Settings & Security</h1>
        <p className="text-sm text-neutral-600 mt-0.5">
          Configure estate dues targets, manage authorized administrators, back up records, and inspect audit history.
        </p>
      </div>

      {/* Estate Profile & Annual Dues Configuration */}
      <section className="bg-white border border-neutral-200 rounded-xl p-6 space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-neutral-900">
            Estate Profile & Dues Targets
          </h2>
          {settingsSaved && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
              <CheckCircle2 className="w-4 h-4" />
              Settings saved
            </span>
          )}
        </div>

        <form onSubmit={handleSaveSettings} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">
                Estate Name *
              </label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.estateNameMax}
                value={form.estateName}
                onChange={(e) => setForm({ ...form, estateName: e.target.value })}
                className="w-full px-3.5 py-2 text-sm border border-neutral-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">
                Active Billing Period *
              </label>
              <PaymentPeriodSelect
                value={form.activePeriod}
                onChange={(nextPeriod) => setForm({ ...form, activePeriod: nextPeriod })}
                activePeriod={settings.activePeriod}
                className="w-full px-3.5 py-2 text-sm bg-white border border-neutral-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-neutral-700 mb-1">
              Estate Address (Printed on Receipts)
            </label>
            <input
              type="text"
              maxLength={FIELD_LIMITS.estateAddressMax}
              value={form.estateAddress}
              onChange={(e) => setForm({ ...form, estateAddress: e.target.value })}
              className="w-full px-3.5 py-2 text-sm border border-neutral-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">
                Security Dues Target (₦) *
              </label>
              <input
                type="number"
                required
                min={0}
                value={form.securityDuesTarget}
                onChange={(e) =>
                  setForm({ ...form, securityDuesTarget: Number(e.target.value) })
                }
                className="w-full px-3.5 py-2 text-sm font-mono-num border border-neutral-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">
                Development Fee Target (₦) *
              </label>
              <input
                type="number"
                required
                min={0}
                value={form.developmentFeeTarget}
                onChange={(e) =>
                  setForm({ ...form, developmentFeeTarget: Number(e.target.value) })
                }
                className="w-full px-3.5 py-2 text-sm font-mono-num border border-neutral-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">
                Road Levy Target (₦) *
              </label>
              <input
                type="number"
                required
                min={0}
                value={form.roadLevyTarget}
                onChange={(e) =>
                  setForm({ ...form, roadLevyTarget: Number(e.target.value) })
                }
                className="w-full px-3.5 py-2 text-sm font-mono-num border border-neutral-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">
                Receipt Prefix *
              </label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.receiptPrefixMax}
                value={form.receiptPrefix}
                onChange={(e) =>
                  setForm({ ...form, receiptPrefix: e.target.value.toUpperCase() })
                }
                className="w-full px-3.5 py-2 text-sm font-mono-num border border-neutral-300 rounded-lg"
              />
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={savingSettings}
              className="px-5 py-2 text-sm font-medium text-white bg-[#0F3D2E] hover:bg-[#14532D] rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
            >
              {savingSettings ? 'Saving...' : 'Save Configuration'}
            </button>
          </div>
        </form>
      </section>

      {/* Resident Self-Registration */}
      <section className="bg-white border border-neutral-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#0F3D2E]" />
            <h2 className="text-base font-semibold text-neutral-900">
              Resident Self-Registration
            </h2>
          </div>
          {selfRegSaved && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
              <CheckCircle2 className="w-4 h-4" />
              Self-registration updated
            </span>
          )}
        </div>

        <p className="text-sm text-neutral-600">
          Allow residents to register their household, view their personal dues dashboard, submit payment updates, and download PDF receipts. All self-registrations and resident payment updates require administrator approval before taking effect.
        </p>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 bg-[#F6F9F7] border border-neutral-200 rounded-lg">
          <div>
            <p className="text-sm font-semibold text-neutral-900">
              Enable Resident Self-Registration
            </p>
            <p className="text-xs text-neutral-600 mt-0.5">
              {form.selfRegistrationEnabled
                ? 'Open — Residents with the link can verify with Google and submit their household details.'
                : 'Off — Only administrators can register new residents.'}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(form.selfRegistrationEnabled)}
            disabled={savingSelfReg}
            onClick={() => {
              const next = {
                ...form,
                selfRegistrationEnabled: !form.selfRegistrationEnabled,
              };
              setForm(next);
              handleSaveSelfRegistration(next);
            }}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
              form.selfRegistrationEnabled ? 'bg-[#0F3D2E]' : 'bg-neutral-300'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                form.selfRegistrationEnabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
          <div>
            <label className="block text-xs font-medium text-neutral-700 mb-1">
              Estate Registration Code (Optional)
            </label>
            <input
              type="text"
              maxLength={FIELD_LIMITS.registrationCodeMax}
              value={form.selfRegistrationCode || ''}
              onChange={(e) => setForm({ ...form, selfRegistrationCode: e.target.value })}
              placeholder="e.g. EGE2027 (leave blank for no code)"
              className="w-full px-3.5 py-2 text-sm font-mono-num border border-neutral-300 rounded-lg"
            />
            <p className="text-[11px] text-neutral-500 mt-1">
              If set, residents must enter this code before submitting their registration.
            </p>
          </div>

          <div className="flex items-center gap-2 sm:pb-5">
            <button
              type="button"
              disabled={savingSelfReg}
              onClick={() => handleSaveSelfRegistration(form)}
              className="px-4 py-2 text-xs font-medium text-white bg-[#0F3D2E] hover:bg-[#14532D] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {savingSelfReg ? 'Saving...' : 'Save Access Code'}
            </button>
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-neutral-800 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              Preview Form
            </button>
          </div>
        </div>

        <div className="space-y-1.5 pt-2 border-t border-neutral-100">
          <label className="block text-xs font-medium text-neutral-700">
            Shareable Resident Self-Registration Link
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              readOnly
              value={selfRegistrationLink}
              onClick={(e) => (e.target as HTMLInputElement).select()}
              className="flex-1 px-3.5 py-2 text-xs font-mono-num bg-neutral-50 border border-neutral-300 rounded-lg text-neutral-700"
            />
            <button
              type="button"
              onClick={handleCopyRegistrationLink}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-[#0F3D2E] bg-[#F6F9F7] border border-[#0F3D2E]/30 hover:bg-emerald-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {linkCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {linkCopied ? 'Link Copied' : 'Copy Link'}
            </button>
          </div>
        </div>
      </section>

      {/* Authorized Administrators */}
      <section className="bg-white border border-neutral-200 rounded-xl p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-[#0F3D2E]" />
          <h2 className="text-base font-semibold text-neutral-900">
            Authorized Administrators
          </h2>
        </div>

        <form onSubmit={handleAddInvite} className="flex flex-col sm:flex-row gap-3">
          <input
            type="email"
            required
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            placeholder="Authorize another Google email (e.g. treasurer@estate.ng)"
            className="flex-1 px-3.5 py-2 text-sm border border-neutral-300 rounded-lg"
          />
          <button
            type="submit"
            disabled={inviting}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#0F3D2E] hover:bg-[#14532D] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            {inviting ? 'Adding...' : 'Authorize Admin'}
          </button>
        </form>

        <div className="divide-y divide-neutral-100 border border-neutral-200 rounded-lg text-sm">
          <div className="px-4 py-3 flex items-center justify-between">
            <div>
              <p className="font-medium text-neutral-900">{BOOTSTRAPPED_ADMIN_EMAIL}</p>
              <p className="text-xs text-neutral-500">Primary Estate Owner</p>
            </div>
            <span className="text-xs font-medium text-[#0F3D2E]">Owner</span>
          </div>

          {admins
            .filter((a) => a.email.toLowerCase() !== BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase())
            .map((a) => (
              <div key={a.id} className="px-4 py-3 flex items-center justify-between">
                <div>
                  <p className="font-medium text-neutral-900">{a.email}</p>
                  <p className="text-xs text-neutral-500">{a.displayName} · Active Admin</p>
                </div>
                <span className="text-xs text-neutral-600">Active</span>
              </div>
            ))}

          {invites.map((inv) => (
            <div key={inv.id} className="px-4 py-3 flex items-center justify-between">
              <div>
                <p className="font-medium text-neutral-900">{inv.email}</p>
                <p className="text-xs text-neutral-500">Authorized by {inv.addedByEmail}</p>
              </div>
              <button
                type="button"
                onClick={() => removeAdminInvite(inv.id)}
                className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:underline cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Revoke
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Backup & Data Export */}
      <section className="bg-white border border-neutral-200 rounded-xl p-6 space-y-4">
        <h2 className="text-base font-semibold text-neutral-900">
          Backup &amp; Data Export
        </h2>
        <p className="text-sm text-neutral-600">
          Download a complete snapshot of all residents, payment records, settings, and audit logs for safekeeping.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleFullJsonBackup}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0F3D2E] hover:bg-[#14532D] rounded-lg transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Download Full JSON Backup
          </button>
          <button
            type="button"
            onClick={handleExportAllPaymentsCsv}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-neutral-800 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export All Payments (CSV)
          </button>
        </div>
      </section>

      {/* Data Cleanup & Demo Record Removal */}
      <section className="bg-white border border-neutral-200 rounded-xl p-6 space-y-5">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-neutral-900">
            Data Cleanup &amp; Demo Record Removal
          </h2>
          <p className="text-sm text-neutral-600">
            Clear seeded demo records or reset test ledger entries before live estate operations.
          </p>
        </div>

        {cleanupNotice && (
          <div className="p-3 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
            {cleanupNotice}
          </div>
        )}
        {cleanupError && (
          <div className="p-3 text-xs font-medium text-red-800 bg-red-50 border border-red-200 rounded-lg">
            {cleanupError}
          </div>
        )}

        {/* Clear Seeded Demo Records */}
        <div className="p-4 bg-[#F9FAF9] border border-neutral-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-neutral-900">
              Sample Demo Records
            </p>
            <p className="text-xs text-neutral-600">
              {hasDemoRecords
                ? `Detected ${demoMatch.demoResidents.length} sample resident(s), ${demoMatch.demoPayments.length} sample payment(s), and ${demoMatch.demoSubmissions.length} submission(s).`
                : 'No sample demo residents or payments detected in your database.'}
            </p>
          </div>
          {hasDemoRecords && onClearDemoRecords && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!confirmClearDemo ? (
                <button
                  type="button"
                  disabled={clearingDemo}
                  onClick={() => {
                    setCleanupNotice(null);
                    setCleanupError(null);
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
                      setCleanupError(null);
                      try {
                        await onClearDemoRecords();
                        setConfirmClearDemo(false);
                        setCleanupNotice('All detected demo residents and payments have been cleared.');
                      } catch (err) {
                        setCleanupError(
                          err instanceof Error ? err.message : 'Failed to clear demo records.'
                        );
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {clearingDemo ? 'Clearing...' : 'Confirm Delete Demo Records'}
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
          )}
        </div>

        {/* Full Ledger Reset (All Residents, Payments, Submissions & Transfer Proofs) */}
        <div className="p-4 border border-red-200 bg-red-50/40 rounded-lg space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-neutral-900 inline-flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
                Reset All Residents &amp; Payment Records
              </p>
              <p className="text-xs text-neutral-600">
                Permanently deletes all {residents.length} resident(s), {payments.length} payment(s), resident submissions, and uploaded transfer receipts while preserving estate settings and admins.
              </p>
            </div>
            {!resetOpen && (
              <button
                type="button"
                disabled={
                  resettingAll ||
                  (residents.length === 0 && payments.length === 0 && submissions.length === 0)
                }
                onClick={() => {
                  setCleanupNotice(null);
                  setCleanupError(null);
                  setResetPhrase('');
                  setResetOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-800 bg-white border border-red-300 hover:bg-red-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Reset All Ledger Data
              </button>
            )}
          </div>

          {resetOpen && (
            <div className="pt-3 border-t border-red-200 space-y-3">
              <p className="text-xs text-red-900">
                Type <span className="font-mono-num font-bold">CLEAR ALL</span> below to permanently remove every resident, payment record, submission, and transfer receipt.
              </p>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <input
                  type="text"
                  value={resetPhrase}
                  onChange={(e) => setResetPhrase(e.target.value)}
                  placeholder="Type CLEAR ALL"
                  className="px-3.5 py-2 text-xs font-mono-num bg-white border border-red-300 rounded-lg sm:w-52"
                />
                <button
                  type="button"
                  disabled={resettingAll || resetPhrase.trim() !== 'CLEAR ALL'}
                  onClick={async () => {
                    setResettingAll(true);
                    setCleanupError(null);
                    try {
                      const res = await clearAllEstateRecords(user);
                      setResetOpen(false);
                      setResetPhrase('');
                      setCleanupNotice(
                        `Cleared ${res.deletedResidents} resident(s), ${res.deletedPayments} payment(s), ${res.deletedSubmissions} submission(s), and ${res.deletedTransferReceipts} transfer receipt(s).`
                      );
                    } catch (err) {
                      setCleanupError(
                        err instanceof Error ? err.message : 'Unable to reset estate records.'
                      );
                    } finally {
                      setResettingAll(false);
                    }
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {resettingAll ? 'Clearing Ledger...' : 'Confirm Reset All Records'}
                </button>
                <button
                  type="button"
                  disabled={resettingAll}
                  onClick={() => {
                    setResetOpen(false);
                    setResetPhrase('');
                  }}
                  className="px-3 py-2 text-xs font-medium text-neutral-700 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          <p className="text-[11px] text-neutral-500">
            Note: Payment audit history logs are append-only by security rule. To purge historical audit log entries as database owner, manage the <span className="font-mono-num">auditLogs</span> collection directly in{' '}
            <a
              href={FIREBASE_CONSOLE_DATA_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-0.5 text-[#0F3D2E] hover:underline font-medium"
            >
              Firebase Console
              <ExternalLink className="w-3 h-3" />
            </a>
            .
          </p>
        </div>
      </section>

      {/* Audit History of Payment Changes */}
      <section className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-neutral-900">
              Payment Audit History
            </h2>
            <p className="text-xs text-neutral-500">
              Immutable log of payment creations, modifications, and deletions
            </p>
          </div>
          <span className="text-xs font-mono-num text-neutral-500">
            {auditLogs.length} entries
          </span>
        </div>

        {auditLogs.length === 0 ? (
          <div className="p-8 text-center text-sm text-neutral-500">
            No payment audit entries recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-xs font-medium text-neutral-500">
                  <th className="py-2.5 px-4">Action</th>
                  <th className="py-2.5 px-4">Receipt</th>
                  <th className="py-2.5 px-4">Resident</th>
                  <th className="py-2.5 px-4">Summary</th>
                  <th className="py-2.5 px-4">Admin</th>
                  <th className="py-2.5 px-4">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-xs">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-neutral-50/60">
                    <td
                      className={`py-2.5 px-4 font-mono-num font-semibold whitespace-nowrap ${
                        log.action === 'DELETE'
                          ? 'text-red-700'
                          : log.action === 'UPDATE'
                          ? 'text-amber-700'
                          : 'text-emerald-700'
                      }`}
                    >
                      {log.action}
                    </td>
                    <td className="py-2.5 px-4 font-mono-num text-neutral-800 whitespace-nowrap">
                      {log.receiptNumber}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-neutral-900 whitespace-nowrap">
                      {log.residentName}
                    </td>
                    <td className="py-2.5 px-4 text-neutral-700 min-w-[240px]">{log.summary}</td>
                    <td className="py-2.5 px-4 text-neutral-600 whitespace-nowrap">
                      {log.performedByEmail}
                    </td>
                    <td className="py-2.5 px-4 font-mono-num text-neutral-500 whitespace-nowrap">
                      {formatTimestampDisplay(log.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Preview Self-Registration Modal */}
      {previewOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-w-lg w-full space-y-3 my-auto">
            <div className="flex items-center justify-between px-4 py-2.5 bg-white border border-neutral-200 rounded-xl">
              <span className="text-xs font-medium text-neutral-700">
                Resident Self-Registration Form Preview
              </span>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                className="p-1 text-neutral-500 hover:text-neutral-900 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ResidentSelfRegisterForm
              user={user}
              config={{
                enabled: Boolean(form.selfRegistrationEnabled),
                estateName: form.estateName,
                estateAddress: form.estateAddress,
                activePeriod: form.activePeriod,
                securityDuesTarget: form.securityDuesTarget,
                developmentFeeTarget: form.developmentFeeTarget,
                roadLevyTarget: form.roadLevyTarget,
                receiptPrefix: form.receiptPrefix,
                requireCode: Boolean(form.selfRegistrationCode?.trim()),
              }}
              existingResident={null}
              onRegistered={() => setPreviewOpen(false)}
              onSignOut={() => setPreviewOpen(false)}
              previewMode
            />
          </div>
        </div>
      )}
    </div>
  );
}
