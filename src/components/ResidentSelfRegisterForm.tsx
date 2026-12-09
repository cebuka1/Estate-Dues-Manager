import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Clock,
  Edit2,
  Eye,
  EyeOff,
  Home,
  Lock,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import {
  APARTMENT_TYPES,
  type OccupancyType,
  type PublicRegistrationConfig,
  type Resident,
} from '../types/estate';
import {
  EmailAuthProvider,
  linkWithCredential,
  type User,
} from '../lib/firebase';
import { selfRegisterResident, updateOwnPendingResident } from '../lib/estateService';
import { FIELD_LIMITS, formatDateDisplay, getTodayISODate } from '../lib/formatters';
import { HouseholdDetailsFields } from './HouseholdDetailsFields';

interface ResidentSelfRegisterFormProps {
  user: User;
  config: PublicRegistrationConfig;
  existingResident: Resident | null;
  onRegistered: (resident: Resident) => void;
  onSignOut: () => void;
  previewMode?: boolean;
  initialDraft?: {
    fullName: string;
    phone: string;
    houseNumber: string;
    blockStreet: string;
    apartmentType: string;
    occupancyType: OccupancyType;
    householdSize: number;
    householdMembers: string[];
    email: string;
    registrationCode: string;
    errorMsg?: string | null;
  };
}

export function ResidentSelfRegisterForm({
  user,
  config,
  existingResident,
  onRegistered,
  onSignOut,
  previewMode = false,
  initialDraft,
}: ResidentSelfRegisterFormProps) {
  const [fullName, setFullName] = useState(
    existingResident?.fullName || initialDraft?.fullName || user.displayName || ''
  );
  const [phone, setPhone] = useState(existingResident?.phone || initialDraft?.phone || '');
  const [houseNumber, setHouseNumber] = useState(
    existingResident?.houseNumber || initialDraft?.houseNumber || ''
  );
  const [blockStreet, setBlockStreet] = useState(
    existingResident?.blockStreet || initialDraft?.blockStreet || ''
  );
  const [apartmentType, setApartmentType] = useState<string>(
    existingResident?.apartmentType || initialDraft?.apartmentType || APARTMENT_TYPES[0]
  );
  const [occupancyType, setOccupancyType] = useState<OccupancyType>(
    existingResident?.occupancyType || initialDraft?.occupancyType || 'Tenant'
  );
  const [householdMembers, setHouseholdMembers] = useState<string[]>(
    existingResident?.householdMembers || initialDraft?.householdMembers || []
  );
  const [householdSize, setHouseholdSize] = useState<number>(
    existingResident?.householdSize ||
      initialDraft?.householdSize ||
      Math.max(1, 1 + (existingResident?.householdMembers?.length || 0))
  );
  const [email, setEmail] = useState(
    existingResident?.email || initialDraft?.email || user.email || ''
  );
  const [registrationCode, setRegistrationCode] = useState(
    initialDraft?.registrationCode || ''
  );

  const hasPasswordProvider = user.providerData?.some(
    (p) => p.providerId === 'password'
  );
  const [loginPassword, setLoginPassword] = useState('');
  const [confirmLoginPassword, setConfirmLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [editingPending, setEditingPending] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(initialDraft?.errorMsg || null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const openEditPending = () => {
    if (!existingResident) return;
    setFullName(existingResident.fullName);
    setPhone(existingResident.phone);
    setHouseNumber(existingResident.houseNumber);
    setBlockStreet(existingResident.blockStreet);
    setApartmentType(existingResident.apartmentType || APARTMENT_TYPES[0]);
    setOccupancyType(existingResident.occupancyType || 'Tenant');
    const members = existingResident.householdMembers || [];
    setHouseholdMembers(members);
    setHouseholdSize(existingResident.householdSize || Math.max(1, 1 + members.length));
    setEmail(existingResident.email || user.email || '');
    setErrorMsg(null);
    setSuccessMsg(null);
    setEditingPending(true);
  };

  const handleResubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!existingResident) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      await updateOwnPendingResident(existingResident.id, {
        fullName,
        phone,
        houseNumber,
        blockStreet,
        apartmentType,
        occupancyType,
        householdSize,
        householdMembers,
        email,
      });
      setEditingPending(false);
      setSuccessMsg('Your household details have been updated and resubmitted for admin review.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update registration.');
    } finally {
      setSubmitting(false);
    }
  };

  if (existingResident && !editingPending) {
    const isRejected = existingResident.approvalStatus === 'rejected';
    const membersList = existingResident.householdMembers || [];
    const totalOccupants =
      existingResident.householdSize || Math.max(1, 1 + membersList.length);

    return (
      <div className="bg-white border border-neutral-200 rounded-xl p-6 sm:p-8 space-y-6">
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${
              isRejected
                ? 'bg-red-50 border-red-200 text-red-700'
                : 'bg-amber-50 border-amber-200 text-amber-700'
            }`}
          >
            {isRejected ? <AlertCircle className="w-5 h-5" /> : <Clock className="w-5 h-5" />}
          </div>
          <div>
            <h1 className="text-xl font-bold text-neutral-900 tracking-tight">
              {isRejected
                ? 'Registration Declined by Administrator'
                : 'Registration Pending Admin Approval'}
            </h1>
            <p className="text-sm text-neutral-600 mt-1">
              {isRejected
                ? `Your household registration for ${config.estateName} was declined. Review and update your details below to resubmit for estate management approval.`
                : `Your registration with ${config.estateName} has been received and is awaiting verification by an estate administrator. Once approved, your personal dues dashboard, payment submission portal, and PDF receipts will unlock automatically.`}
            </p>
          </div>
        </div>

        {successMsg && (
          <div className="p-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
            {successMsg}
          </div>
        )}

        <dl className="divide-y divide-neutral-100 border border-neutral-200 rounded-lg px-4 text-sm">
          <div className="py-2.5 flex items-center justify-between gap-4">
            <dt className="text-neutral-500">Approval Status</dt>
            <dd
              className={`font-semibold text-right ${
                isRejected ? 'text-red-700' : 'text-amber-700'
              }`}
            >
              {isRejected ? 'Declined' : 'Pending Approval'}
            </dd>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-4">
            <dt className="text-neutral-500">Full Name</dt>
            <dd className="font-medium text-neutral-900 text-right">{existingResident.fullName}</dd>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-4">
            <dt className="text-neutral-500">Residency Status</dt>
            <dd className="font-semibold text-neutral-900 text-right">
              {existingResident.occupancyType === 'Landlord'
                ? 'Landlord (Property Owner)'
                : existingResident.occupancyType === 'Tenant'
                ? 'Tenant (Renting Occupant)'
                : '—'}
            </dd>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-4">
            <dt className="text-neutral-500">House &amp; Street</dt>
            <dd className="font-medium text-neutral-900 text-right">
              {existingResident.houseNumber} · {existingResident.blockStreet}
            </dd>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-4">
            <dt className="text-neutral-500">Type of Apartment</dt>
            <dd className="font-medium text-neutral-900 text-right">
              {existingResident.apartmentType || '—'}
            </dd>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-4">
            <dt className="text-neutral-500">Household Occupants</dt>
            <dd className="font-mono-num font-medium text-neutral-900 text-right">
              {totalOccupants} {totalOccupants === 1 ? 'person' : 'people'}
            </dd>
          </div>
          {membersList.length > 0 && (
            <div className="py-2.5 flex items-start justify-between gap-4">
              <dt className="text-neutral-500 shrink-0">Household Members</dt>
              <dd className="text-xs text-neutral-800 text-right space-y-0.5">
                {membersList.map((m, idx) => (
                  <p key={`${m}-${idx}`}>{m}</p>
                ))}
              </dd>
            </div>
          )}
          <div className="py-2.5 flex items-center justify-between gap-4">
            <dt className="text-neutral-500">Phone Number</dt>
            <dd className="font-mono-num text-neutral-900 text-right">{existingResident.phone}</dd>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-4">
            <dt className="text-neutral-500">Date Submitted</dt>
            <dd className="font-mono-num text-neutral-900 text-right">
              {formatDateDisplay(existingResident.dateRegistered)}
            </dd>
          </div>
        </dl>

        {!previewMode && (
          <div className="flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={openEditPending}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#0F3D2E] hover:bg-[#14532D] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Edit2 className="w-4 h-4" />
              {isRejected ? 'Edit & Resubmit Registration' : 'Update Household Details'}
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-neutral-800 bg-neutral-100 hover:bg-neutral-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
        )}
      </div>
    );
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (previewMode) {
      setErrorMsg('This is a live preview of what residents see when they open your self-registration link.');
      return;
    }

    if (loginPassword.length > 0) {
      if (loginPassword.length < 8) {
        setErrorMsg('Login password must be at least 8 characters.');
        return;
      }
      if (loginPassword !== confirmLoginPassword) {
        setErrorMsg('Login passwords do not match.');
        return;
      }
    }

    setErrorMsg(null);
    setSubmitting(true);
    try {
      if (loginPassword && user.email && !hasPasswordProvider) {
        try {
          const cred = EmailAuthProvider.credential(user.email, loginPassword);
          await linkWithCredential(user, cred);
        } catch (linkErr) {
          const code = (linkErr as { code?: string })?.code || '';
          if (code === 'auth/operation-not-allowed') {
            throw new Error(
              'Email/Password login is not enabled yet in Firebase Authentication. Leave the optional password blank to register with Google, or ask the administrator to enable Email/Password sign-in.'
            );
          }
          if (code !== 'auth/provider-already-linked') {
            throw linkErr;
          }
        }
      }

      const created = await selfRegisterResident(
        {
          fullName,
          phone,
          houseNumber,
          blockStreet,
          apartmentType,
          occupancyType,
          householdSize,
          householdMembers,
          email,
          dateRegistered: getTodayISODate(),
          registrationCode,
        },
        user
      );
      onRegistered(created);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to complete registration.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-white border border-neutral-200 rounded-xl p-6 sm:p-8 space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-[#0F3D2E]">
            <Home className="w-3.5 h-3.5" />
            <span>{editingPending ? 'Update Household Registration' : 'Resident Self-Registration'}</span>
          </div>
          <h1 className="text-xl font-bold text-neutral-900 tracking-tight">
            {editingPending ? 'Update Your Household Details' : 'Register Your Household'}
          </h1>
          <p className="text-xs text-neutral-600">
            Signed in as <span className="font-medium text-neutral-900">{user.email}</span> · Subject to admin approval
          </p>
        </div>

        {!previewMode && (
          <button
            type="button"
            onClick={editingPending ? () => setEditingPending(false) : onSignOut}
            className="inline-flex items-center gap-1 text-xs font-medium text-neutral-600 hover:text-neutral-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {editingPending ? (
              'Cancel'
            ) : (
              <>
                <LogOut className="w-3.5 h-3.5" />
                Switch Account
              </>
            )}
          </button>
        )}
      </div>

      {errorMsg && (
        <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
          {errorMsg}
        </div>
      )}

      <form onSubmit={editingPending ? handleResubmit : handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-neutral-700 mb-1">
            Full Name *
          </label>
          <input
            type="text"
            required
            minLength={FIELD_LIMITS.fullNameMin}
            maxLength={FIELD_LIMITS.fullNameMax}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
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
              minLength={FIELD_LIMITS.houseNumberMin}
              maxLength={FIELD_LIMITS.houseNumberMax}
              value={houseNumber}
              onChange={(e) => setHouseNumber(e.target.value)}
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
              minLength={FIELD_LIMITS.blockStreetMin}
              maxLength={FIELD_LIMITS.blockStreetMax}
              value={blockStreet}
              onChange={(e) => setBlockStreet(e.target.value)}
              placeholder="e.g. Block B, Palm Close"
              className="w-full px-3.5 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-neutral-700 mb-1">
              Type of Apartment *
            </label>
            <select
              required
              value={apartmentType}
              onChange={(e) => setApartmentType(e.target.value)}
              className="w-full px-3.5 py-2 text-sm bg-white border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
            >
              {APARTMENT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-neutral-700 mb-1">
              Phone Number *
            </label>
            <input
              type="tel"
              required
              minLength={FIELD_LIMITS.phoneMin}
              maxLength={FIELD_LIMITS.phoneMax}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="e.g. 0803 456 7890"
              className="w-full px-3.5 py-2 text-sm font-mono-num border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-neutral-700 mb-1">
            Email Address
          </label>
          <input
            type="email"
            maxLength={FIELD_LIMITS.emailMax}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="resident@example.com"
            className="w-full px-3.5 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
          />
        </div>

        <HouseholdDetailsFields
          occupancyType={occupancyType}
          onOccupancyTypeChange={setOccupancyType}
          householdSize={householdSize}
          onHouseholdSizeChange={setHouseholdSize}
          householdMembers={householdMembers}
          onHouseholdMembersChange={setHouseholdMembers}
        />

        {!editingPending && !hasPasswordProvider && (
          <div className="space-y-3 pt-3 border-t border-neutral-100">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-700">
                <Lock className="w-3.5 h-3.5 text-[#0F3D2E]" />
                Create Login Password (Optional for Google accounts)
              </span>
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] text-neutral-600 hover:text-neutral-900 cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type={showPassword ? 'text' : 'password'}
                minLength={8}
                maxLength={128}
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="Min 8 characters"
                className="w-full px-3.5 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
              />
              <input
                type={showPassword ? 'text' : 'password'}
                minLength={8}
                maxLength={128}
                value={confirmLoginPassword}
                onChange={(e) => setConfirmLoginPassword(e.target.value)}
                placeholder="Confirm password"
                className="w-full px-3.5 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
              />
            </div>
          </div>
        )}

        {!editingPending && config.requireCode && (
          <div>
            <label className="block text-xs font-medium text-neutral-700 mb-1">
              Estate Registration Code *
            </label>
            <input
              type="text"
              required
              maxLength={FIELD_LIMITS.registrationCodeMax}
              value={registrationCode}
              onChange={(e) => setRegistrationCode(e.target.value)}
              placeholder="Enter code shared by estate management"
              className="w-full px-3.5 py-2 text-sm font-mono-num border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
            />
          </div>
        )}

        <p className="text-[11px] text-neutral-500">
          Your household registration will be reviewed by estate administration before your personal dashboard and payment receipt portal are activated.
        </p>

        <button
          type="submit"
          disabled={submitting}
          className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0F3D2E] hover:bg-[#14532D] rounded-lg transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
        >
          <ShieldCheck className="w-4 h-4 shrink-0" />
          {submitting
            ? 'Submitting...'
            : editingPending
            ? 'Save & Resubmit for Approval'
            : 'Submit Registration for Approval'}
        </button>
      </form>
    </div>
  );
}
