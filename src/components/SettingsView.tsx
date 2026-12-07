import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Database, Download, Shield, Trash2, UserPlus } from 'lucide-react';
import type {
  AdminInvite,
  AdminUser,
  AuditLogEntry,
  EstateSettings,
  PaymentRecord,
  Resident,
} from '../types/estate';
import type { User } from '../lib/firebase';
import {
  addAdminInvite,
  BOOTSTRAPPED_ADMIN_EMAIL,
  removeAdminInvite,
  saveEstateSettings,
} from '../lib/estateService';
import { FIELD_LIMITS, formatTimestampDisplay, getTodayISODate } from '../lib/formatters';
import { downloadJsonBackup, exportToCsv } from '../lib/exportUtils';

interface SettingsViewProps {
  settings: EstateSettings;
  residents: Resident[];
  payments: PaymentRecord[];
  auditLogs: AuditLogEntry[];
  admins: AdminUser[];
  invites: AdminInvite[];
  user: User;
  seeding: boolean;
  onSeedSampleData: () => void;
}

export function SettingsView({
  settings,
  residents,
  payments,
  auditLogs,
  admins,
  invites,
  user,
  seeding,
  onSeedSampleData,
}: SettingsViewProps) {
  const [form, setForm] = useState<EstateSettings>(settings);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsSaved, setSettingsSaved] = useState(false);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviting, setInviting] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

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
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.activePeriodMax}
                value={form.activePeriod}
                onChange={(e) => setForm({ ...form, activePeriod: e.target.value })}
                placeholder="e.g. January–December 2027"
                className="w-full px-3.5 py-2 text-sm border border-neutral-300 rounded-lg"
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
          Backup & Data Export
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
          {residents.length === 0 && (
            <button
              type="button"
              disabled={seeding}
              onClick={onSeedSampleData}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#0F3D2E] bg-[#F6F9F7] border border-neutral-300 hover:bg-neutral-100 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              <Database className="w-3.5 h-3.5" />
              {seeding ? 'Loading Sample Data...' : 'Load Sample Estate Data'}
            </button>
          )}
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
    </div>
  );
}
