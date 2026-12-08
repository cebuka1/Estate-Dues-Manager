import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import {
  auth,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updateProfile,
  type User,
} from '../lib/firebase';
import {
  APARTMENT_TYPES,
  type OccupancyType,
  type PublicRegistrationConfig,
  type Resident,
} from '../types/estate';
import {
  selfRegisterResident,
  subscribeOwnResident,
  subscribePublicRegistrationConfig,
} from '../lib/estateService';
import {
  DEFAULT_ESTATE_SETTINGS,
  FIELD_LIMITS,
  getTodayISODate,
  isResidentApproved,
} from '../lib/formatters';
import { HouseholdDetailsFields } from './HouseholdDetailsFields';
import { ResidentSelfRegisterForm } from './ResidentSelfRegisterForm';
import { ResidentPortalView } from './ResidentPortalView';

interface AuthGateProps {
  loading: boolean;
  user: User | null;
  isAuthorized: boolean;
  authError: string | null;
  authRefreshTick: number;
  estateName: string;
  onSignIn: () => void;
  onSignOut: () => void;
  onRefreshUser: () => Promise<boolean>;
}

interface RegistrationDraft {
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
}

const DRAFT_KEY_PREFIX = 'res_reg_draft_';

function loadRegistrationDraft(uid: string): RegistrationDraft | null {
  try {
    const raw = window.sessionStorage.getItem(`${DRAFT_KEY_PREFIX}${uid}`);
    if (!raw) return null;
    return JSON.parse(raw) as RegistrationDraft;
  } catch {
    return null;
  }
}

function saveRegistrationDraft(uid: string, draft: RegistrationDraft): void {
  try {
    window.sessionStorage.setItem(`${DRAFT_KEY_PREFIX}${uid}`, JSON.stringify(draft));
  } catch {
    // ignore storage quota or restricted browsing mode errors
  }
}

function clearRegistrationDraft(uid: string): void {
  try {
    window.sessionStorage.removeItem(`${DRAFT_KEY_PREFIX}${uid}`);
  } catch {
    // ignore
  }
}

function mapFirebaseAuthError(err: unknown, fallback: string): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return 'Email & Password sign-in is not yet enabled in Firebase Authentication. Enable "Email/Password" under Authentication -> Sign-in method in Firebase Console, or use Google Sign-In below.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Switch to Resident Sign-In to log in with your password.';
    case 'auth/weak-password':
      return 'Password is too weak. Please choose at least 8 characters.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email address or password. Check your details or reset your password.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment before trying again.';
    default:
      return err instanceof Error ? err.message : fallback;
  }
}

export function AuthGate({
  loading,
  user,
  isAuthorized,
  authError,
  authRefreshTick,
  estateName,
  onSignIn,
  onSignOut,
  onRefreshUser,
}: AuthGateProps) {
  const [publicConfig, setPublicConfig] = useState<PublicRegistrationConfig>({
    enabled: false,
    estateName: estateName || DEFAULT_ESTATE_SETTINGS.estateName,
    estateAddress: DEFAULT_ESTATE_SETTINGS.estateAddress,
    activePeriod: DEFAULT_ESTATE_SETTINGS.activePeriod,
    securityDuesTarget: DEFAULT_ESTATE_SETTINGS.securityDuesTarget,
    developmentFeeTarget: DEFAULT_ESTATE_SETTINGS.developmentFeeTarget,
    roadLevyTarget: DEFAULT_ESTATE_SETTINGS.roadLevyTarget,
    receiptPrefix: DEFAULT_ESTATE_SETTINGS.receiptPrefix,
    requireCode: false,
  });

  const [portalMode, setPortalMode] = useState<'admin' | 'resident'>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('register') === 'resident') {
        return 'resident';
      }
    }
    return 'admin';
  });
  const [residentAuthMode, setResidentAuthMode] = useState<'register' | 'signin'>('register');

  // Pre-auth Resident Registration Form state
  const [regFullName, setRegFullName] = useState('');
  const [regHouseNumber, setRegHouseNumber] = useState('');
  const [regBlockStreet, setRegBlockStreet] = useState('');
  const [regApartmentType, setRegApartmentType] = useState<string>(APARTMENT_TYPES[0]);
  const [regOccupancyType, setRegOccupancyType] = useState<OccupancyType>('Tenant');
  const [regHouseholdMembers, setRegHouseholdMembers] = useState<string[]>([]);
  const [regHouseholdSize, setRegHouseholdSize] = useState<number>(1);
  const [regPhone, setRegPhone] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [regShowPassword, setRegShowPassword] = useState(false);
  const [regCode, setRegCode] = useState('');
  const [regSubmitting, setRegSubmitting] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);

  // Resident Email + Password Sign-In state
  const [signInEmail, setSignInEmail] = useState('');
  const [signInPassword, setSignInPassword] = useState('');
  const [signInShowPassword, setSignInShowPassword] = useState(false);
  const [signInBusy, setSignInBusy] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);
  const [signInInfo, setSignInInfo] = useState<string | null>(null);

  // Email verification & resident record state for authenticated non-admin users
  const [checkingResident, setCheckingResident] = useState(false);
  const [ownResident, setOwnResident] = useState<Resident | null>(null);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifyInfo, setVerifyInfo] = useState<string | null>(null);
  const autoSubmittingDraftRef = useRef(false);

  const isEmailVerified = Boolean(
    user && (auth.currentUser?.emailVerified || user.emailVerified)
  );
  // Ensure authRefreshTick participates in render evaluation
  void authRefreshTick;

  useEffect(() => {
    const unsub = subscribePublicRegistrationConfig((cfg) => {
      setPublicConfig(cfg);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!user || isAuthorized || !isEmailVerified) {
      setOwnResident(null);
      setCheckingResident(false);
      return;
    }
    setCheckingResident(true);
    const unsub = subscribeOwnResident(user.uid, (res) => {
      setOwnResident(res);
      setCheckingResident(false);
    });
    return unsub;
  }, [user, isAuthorized, isEmailVerified]);

  // If user verified email and has a pending non-password draft in sessionStorage, auto-submit it once
  useEffect(() => {
    if (
      !user ||
      isAuthorized ||
      !isEmailVerified ||
      checkingResident ||
      ownResident ||
      autoSubmittingDraftRef.current
    ) {
      return;
    }
    const draft = loadRegistrationDraft(user.uid);
    if (!draft) return;

    autoSubmittingDraftRef.current = true;
    setVerifyBusy(true);
    setVerifyError(null);
    selfRegisterResident(
      {
        ...draft,
        dateRegistered: getTodayISODate(),
      },
      auth.currentUser || user
    )
      .then((created) => {
        clearRegistrationDraft(user.uid);
        setOwnResident(created);
      })
      .catch((err) => {
        setVerifyError(
          err instanceof Error
            ? err.message
            : 'Unable to submit your household registration. Please review the form below.'
        );
      })
      .finally(() => {
        setVerifyBusy(false);
        autoSubmittingDraftRef.current = false;
      });
  }, [user, isAuthorized, isEmailVerified, checkingResident, ownResident]);

  const displayEstateName = publicConfig.estateName || estateName;

  const handleSignOutCleanup = () => {
    if (user) {
      clearRegistrationDraft(user.uid);
    }
    setVerifyError(null);
    setVerifyInfo(null);
    onSignOut();
  };

  const handleCreateResidentAccount = async (e: FormEvent) => {
    e.preventDefault();
    setRegError(null);

    if (regFullName.trim().length < FIELD_LIMITS.fullNameMin) {
      setRegError('Full name must be at least 2 characters.');
      return;
    }
    if (regHouseNumber.trim().length < FIELD_LIMITS.houseNumberMin) {
      setRegError('House number is required.');
      return;
    }
    if (regBlockStreet.trim().length < FIELD_LIMITS.blockStreetMin) {
      setRegError('Block or street name is required.');
      return;
    }
    if (regPhone.trim().length < FIELD_LIMITS.phoneMin) {
      setRegError('Please enter a valid phone number.');
      return;
    }
    if (!regEmail.trim() || !regEmail.includes('@')) {
      setRegError('Please enter a valid email address.');
      return;
    }
    if (regPassword.length < 8) {
      setRegError('Login password must be at least 8 characters.');
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setRegError('Passwords do not match. Please re-enter to confirm.');
      return;
    }
    if (publicConfig.requireCode && !regCode.trim()) {
      setRegError('Estate registration code is required.');
      return;
    }

    setRegSubmitting(true);
    try {
      const cred = await createUserWithEmailAndPassword(
        auth,
        regEmail.trim(),
        regPassword
      );
      try {
        await updateProfile(cred.user, { displayName: regFullName.trim() });
      } catch {
        // Non-fatal if display name update fails
      }

      // Persist only non-password household details in sessionStorage while verifying email
      saveRegistrationDraft(cred.user.uid, {
        fullName: regFullName.trim(),
        phone: regPhone.trim(),
        houseNumber: regHouseNumber.trim(),
        blockStreet: regBlockStreet.trim(),
        apartmentType: regApartmentType,
        occupancyType: regOccupancyType,
        householdSize: Math.max(
          FIELD_LIMITS.householdSizeMin,
          1 + regHouseholdMembers.length,
          regHouseholdSize
        ),
        householdMembers: regHouseholdMembers,
        email: regEmail.trim(),
        registrationCode: regCode.trim(),
      });

      setRegPassword('');
      setRegConfirmPassword('');

      try {
        await sendEmailVerification(cred.user);
        setVerifyInfo(
          `A verification link has been sent to ${regEmail.trim()}. Verify your email to complete your household registration.`
        );
      } catch (verErr) {
        setVerifyError(
          verErr instanceof Error
            ? verErr.message
            : 'Account created, but we could not send the verification email yet. Click Resend below.'
        );
      }
    } catch (err) {
      setRegError(mapFirebaseAuthError(err, 'Unable to create resident account.'));
    } finally {
      setRegSubmitting(false);
    }
  };

  const handleResidentEmailSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setSignInError(null);
    setSignInInfo(null);

    if (!signInEmail.trim() || !signInPassword) {
      setSignInError('Enter your registered email address and password.');
      return;
    }

    setSignInBusy(true);
    try {
      await signInWithEmailAndPassword(auth, signInEmail.trim(), signInPassword);
      setSignInPassword('');
    } catch (err) {
      setSignInError(mapFirebaseAuthError(err, 'Unable to sign in.'));
    } finally {
      setSignInBusy(false);
    }
  };

  const handleForgotPassword = async () => {
    setSignInError(null);
    setSignInInfo(null);
    if (!signInEmail.trim() || !signInEmail.includes('@')) {
      setSignInError('Enter your email address above first, then click Forgot password.');
      return;
    }
    setSignInBusy(true);
    try {
      await sendPasswordResetEmail(auth, signInEmail.trim());
      setSignInInfo(
        `Password reset instructions sent to ${signInEmail.trim()}. Check your inbox and spam folder.`
      );
    } catch (err) {
      setSignInError(mapFirebaseAuthError(err, 'Unable to send password reset email.'));
    } finally {
      setSignInBusy(false);
    }
  };

  const handleResendVerification = async () => {
    const targetUser = auth.currentUser || user;
    if (!targetUser) return;
    setVerifyBusy(true);
    setVerifyError(null);
    setVerifyInfo(null);
    try {
      await sendEmailVerification(targetUser);
      setVerifyInfo(
        `Verification email resent to ${targetUser.email}. Check your inbox and spam folder.`
      );
    } catch (err) {
      setVerifyError(mapFirebaseAuthError(err, 'Unable to resend verification email.'));
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleCheckVerifiedAndContinue = async () => {
    const targetUser = auth.currentUser || user;
    if (!targetUser) return;
    setVerifyBusy(true);
    setVerifyError(null);
    setVerifyInfo(null);
    try {
      const verified = await onRefreshUser();
      if (!verified) {
        setVerifyError(
          `Your email (${targetUser.email}) is not verified yet. Please open the verification link sent to your inbox (and check spam), then click this button again.`
        );
        return;
      }
      const draft = loadRegistrationDraft(targetUser.uid);
      if (draft && !autoSubmittingDraftRef.current) {
        autoSubmittingDraftRef.current = true;
        try {
          const created = await selfRegisterResident(
            {
              ...draft,
              dateRegistered: getTodayISODate(),
            },
            auth.currentUser || targetUser
          );
          clearRegistrationDraft(targetUser.uid);
          setOwnResident(created);
        } finally {
          autoSubmittingDraftRef.current = false;
        }
      }
    } catch (err) {
      setVerifyError(
        err instanceof Error ? err.message : 'Unable to verify your email status.'
      );
    } finally {
      setVerifyBusy(false);
    }
  };

  if (loading || checkingResident) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 mx-auto border-2 border-[#0F3D2E] border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-neutral-600">Verifying account session...</p>
        </div>
      </div>
    );
  }

  if (user && !isAuthorized) {
    if (!isEmailVerified) {
      const draft = loadRegistrationDraft(user.uid);
      return (
        <div className="min-h-screen bg-[#F9FAF9] flex flex-col justify-between p-6">
          <header className="max-w-5xl w-full mx-auto flex items-center justify-between py-2 border-b border-neutral-200">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#0F3D2E] flex items-center justify-center text-[#D4AF37]">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <span className="font-display font-semibold text-neutral-900 tracking-tight whitespace-nowrap">
                {displayEstateName}
              </span>
            </div>
            <span className="text-xs text-neutral-500 whitespace-nowrap">
              Email Verification
            </span>
          </header>

          <main className="max-w-lg w-full mx-auto my-auto py-8">
            <div className="bg-white border border-neutral-200 rounded-xl p-6 sm:p-8 space-y-5">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-lg bg-[#F6F9F7] border border-[#0F3D2E]/20 flex items-center justify-center text-[#0F3D2E] shrink-0">
                  <Mail className="w-5 h-5" />
                </div>
                <div>
                  <h1 className="text-xl font-bold text-neutral-900 tracking-tight">
                    Verify Your Email to Continue
                  </h1>
                  <p className="text-sm text-neutral-600 mt-1 leading-relaxed">
                    We created your resident login for{' '}
                    <span className="font-semibold text-neutral-900">{user.email}</span>. Click
                    the verification link sent to your email address, then click below to complete
                    your registration.
                  </p>
                </div>
              </div>

              {draft && (
                <div className="p-3.5 bg-[#F6F9F7] border border-neutral-200 rounded-lg text-xs space-y-1">
                  <p className="font-semibold text-neutral-900">
                    Household details ready to submit:
                  </p>
                  <p className="text-neutral-700">
                    {draft.fullName} ·{' '}
                    <span className="font-semibold text-[#0F3D2E]">{draft.occupancyType}</span> ·{' '}
                    {draft.houseNumber}, {draft.blockStreet}
                  </p>
                  <p className="text-neutral-600">
                    {draft.apartmentType} · {draft.householdSize}{' '}
                    {draft.householdSize === 1 ? 'occupant' : 'occupants'}
                    {draft.householdMembers.length > 0
                      ? ` (${draft.householdMembers.join(', ')})`
                      : ''}
                  </p>
                </div>
              )}

              {verifyInfo && (
                <div className="p-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
                  <span>{verifyInfo}</span>
                </div>
              )}

              {verifyError && (
                <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{verifyError}</span>
                </div>
              )}

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={verifyBusy}
                  onClick={handleCheckVerifiedAndContinue}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0F3D2E] hover:bg-[#14532D] rounded-lg transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className={`w-4 h-4 ${verifyBusy ? 'animate-spin' : ''}`} />
                  {verifyBusy
                    ? 'Checking Verification...'
                    : draft
                    ? "I've Verified My Email — Submit Registration"
                    : "I've Verified My Email — Continue"}
                </button>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={verifyBusy}
                    onClick={handleResendVerification}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-[#0F3D2E] bg-[#F6F9F7] border border-[#0F3D2E]/25 hover:bg-emerald-50 rounded-lg transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    Resend Verification Email
                  </button>
                  <button
                    type="button"
                    onClick={handleSignOutCleanup}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out &amp; Switch Account
                  </button>
                </div>
              </div>
            </div>
          </main>

          <footer className="max-w-5xl w-full mx-auto py-4 text-xs text-neutral-400 text-center">
            {displayEstateName} · Resident Self-Registration &amp; Portal
          </footer>
        </div>
      );
    }

    if (ownResident && isResidentApproved(ownResident)) {
      return (
        <ResidentPortalView
          resident={ownResident}
          user={user}
          config={publicConfig}
          onSignOut={handleSignOutCleanup}
        />
      );
    }

    if (ownResident || publicConfig.enabled) {
      return (
        <div className="min-h-screen bg-[#F9FAF9] flex flex-col justify-between p-6">
          <header className="max-w-5xl w-full mx-auto flex items-center justify-between py-2 border-b border-neutral-200">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#0F3D2E] flex items-center justify-center text-[#D4AF37]">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <span className="font-display font-semibold text-neutral-900 tracking-tight whitespace-nowrap">
                {displayEstateName}
              </span>
            </div>
            <span className="text-xs text-neutral-500 whitespace-nowrap">
              Resident Portal
            </span>
          </header>

          <main className="max-w-lg w-full mx-auto my-auto py-8">
            <ResidentSelfRegisterForm
              user={user}
              config={publicConfig}
              existingResident={ownResident}
              onRegistered={(created) => setOwnResident(created)}
              onSignOut={handleSignOutCleanup}
            />
          </main>

          <footer className="max-w-5xl w-full mx-auto py-4 text-xs text-neutral-400 text-center">
            {displayEstateName} · Resident Self-Registration &amp; Portal
          </footer>
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-neutral-200 rounded-xl p-8 space-y-5">
          <div className="w-11 h-11 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-800">
            <Lock className="w-5 h-5" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-semibold text-neutral-900">
              Administrator Access Required
            </h1>
            <p className="text-sm text-neutral-600 leading-relaxed">
              Signed in as <span className="font-medium text-neutral-900">{user.email}</span>.
              Only authorized estate administrators can view resident records and record payments.
            </p>
            <p className="text-xs text-neutral-500">
              Ask the primary estate administrator to authorize your email or enable Resident Self-Registration in Settings.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSignOutCleanup}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-neutral-800 bg-neutral-100 hover:bg-neutral-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sign Out &amp; Switch Account
          </button>
        </div>
      </div>
    );
  }

  const isWideResidentRegister =
    portalMode === 'resident' && publicConfig.enabled && residentAuthMode === 'register';

  return (
    <div className="min-h-screen bg-white flex flex-col justify-between p-6">
      <header className="max-w-5xl w-full mx-auto flex items-center justify-between py-2 border-b border-neutral-200">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#0F3D2E] flex items-center justify-center text-[#D4AF37]">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <span className="font-display font-semibold text-neutral-900 tracking-tight whitespace-nowrap">
            {displayEstateName}
          </span>
        </div>
        <span className="text-xs text-neutral-500 whitespace-nowrap">
          Estate Dues Ledger
        </span>
      </header>

      <main
        className={`${
          isWideResidentRegister ? 'max-w-xl' : 'max-w-md'
        } w-full mx-auto my-auto py-8 sm:py-10 space-y-4`}
      >
        {publicConfig.enabled && (
          <div className="grid grid-cols-2 gap-1 p-1 bg-neutral-100 rounded-lg">
            <button
              type="button"
              onClick={() => setPortalMode('admin')}
              className={`py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                portalMode === 'admin'
                  ? 'bg-white text-neutral-900 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              Admin Sign-In
            </button>
            <button
              type="button"
              onClick={() => setPortalMode('resident')}
              className={`py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                portalMode === 'resident'
                  ? 'bg-white text-neutral-900 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              Resident Portal
            </button>
          </div>
        )}

        <div className="bg-white border border-neutral-200 rounded-xl p-6 sm:p-8 space-y-6">
          <div className="h-1 w-12 bg-[#B48A3E] rounded-sm" />

          {portalMode === 'resident' && publicConfig.enabled ? (
            <>
              <div className="space-y-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F3D2E]">
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Resident Self-Service Open</span>
                </div>
                <h1 className="text-2xl font-bold text-neutral-900 tracking-tight text-balance">
                  Resident Portal &amp; Registration
                </h1>
                <p className="text-sm text-neutral-600 leading-relaxed">
                  Register your household as a Landlord or Tenant, list your household members, and
                  create your login password—or sign in to check dues, submit payment updates, and
                  download PDF receipts (subject to admin approval).
                </p>
              </div>

              <div className="grid grid-cols-2 gap-1 p-1 bg-neutral-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setResidentAuthMode('register');
                    setSignInError(null);
                  }}
                  className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    residentAuthMode === 'register'
                      ? 'bg-[#0F3D2E] text-white'
                      : 'text-neutral-700 hover:text-neutral-900'
                  }`}
                >
                  New Resident Registration
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setResidentAuthMode('signin');
                    setRegError(null);
                  }}
                  className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    residentAuthMode === 'signin'
                      ? 'bg-[#0F3D2E] text-white'
                      : 'text-neutral-700 hover:text-neutral-900'
                  }`}
                >
                  Resident Sign-In
                </button>
              </div>

              {authError && (
                <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
                  {authError}
                </div>
              )}

              {residentAuthMode === 'register' ? (
                <form onSubmit={handleCreateResidentAccount} className="space-y-4">
                  {regError && (
                    <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg space-y-1.5">
                      <p>{regError}</p>
                      {regError.includes('already exists') && (
                        <button
                          type="button"
                          onClick={() => {
                            setSignInEmail(regEmail);
                            setResidentAuthMode('signin');
                            setRegError(null);
                          }}
                          className="font-semibold text-[#0F3D2E] underline cursor-pointer"
                        >
                          Switch to Resident Sign-In &rarr;
                        </button>
                      )}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-neutral-700 mb-1">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={FIELD_LIMITS.fullNameMin}
                      maxLength={FIELD_LIMITS.fullNameMax}
                      value={regFullName}
                      onChange={(e) => setRegFullName(e.target.value)}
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
                        value={regHouseNumber}
                        onChange={(e) => setRegHouseNumber(e.target.value)}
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
                        value={regBlockStreet}
                        onChange={(e) => setRegBlockStreet(e.target.value)}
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
                        value={regApartmentType}
                        onChange={(e) => setRegApartmentType(e.target.value)}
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
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value)}
                        placeholder="e.g. 0803 456 7890"
                        className="w-full px-3.5 py-2 text-sm font-mono-num border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
                      />
                    </div>
                  </div>

                  <HouseholdDetailsFields
                    occupancyType={regOccupancyType}
                    onOccupancyTypeChange={setRegOccupancyType}
                    householdSize={regHouseholdSize}
                    onHouseholdSizeChange={setRegHouseholdSize}
                    householdMembers={regHouseholdMembers}
                    onHouseholdMembersChange={setRegHouseholdMembers}
                  />

                  <div className="space-y-3 pt-3 border-t border-neutral-100">
                    <div>
                      <label className="block text-xs font-medium text-neutral-700 mb-1">
                        Email Address (Used for Login &amp; Receipts) *
                      </label>
                      <input
                        type="email"
                        required
                        maxLength={FIELD_LIMITS.emailMax}
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="resident@example.com"
                        className="w-full px-3.5 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-700">
                          <Lock className="w-3.5 h-3.5 text-[#0F3D2E]" />
                          Create Login Password *
                        </label>
                        <button
                          type="button"
                          onClick={() => setRegShowPassword((v) => !v)}
                          className="inline-flex items-center gap-1 text-[11px] text-neutral-600 hover:text-neutral-900 cursor-pointer"
                        >
                          {regShowPassword ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                          {regShowPassword ? 'Hide' : 'Show'}
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type={regShowPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          maxLength={128}
                          value={regPassword}
                          onChange={(e) => setRegPassword(e.target.value)}
                          placeholder="Min 8 characters"
                          autoComplete="new-password"
                          className="w-full px-3.5 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
                        />
                        <input
                          type={regShowPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          maxLength={128}
                          value={regConfirmPassword}
                          onChange={(e) => setRegConfirmPassword(e.target.value)}
                          placeholder="Confirm password"
                          autoComplete="new-password"
                          className="w-full px-3.5 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
                        />
                      </div>
                    </div>
                  </div>

                  {publicConfig.requireCode && (
                    <div>
                      <label className="block text-xs font-medium text-neutral-700 mb-1">
                        Estate Registration Code *
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={FIELD_LIMITS.registrationCodeMax}
                        value={regCode}
                        onChange={(e) => setRegCode(e.target.value)}
                        placeholder="Enter code shared by estate management"
                        className="w-full px-3.5 py-2 text-sm font-mono-num border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={regSubmitting}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0F3D2E] hover:bg-[#14532D] rounded-lg transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    <UserPlus className="w-4 h-4 shrink-0" />
                    {regSubmitting
                      ? 'Creating Account...'
                      : 'Create Account & Register Household'}
                  </button>

                  <div className="relative py-1 flex items-center">
                    <div className="flex-1 border-t border-neutral-200" />
                    <span className="px-3 text-[11px] text-neutral-400">
                      or continue with Google
                    </span>
                    <div className="flex-1 border-t border-neutral-200" />
                  </div>

                  <button
                    type="button"
                    onClick={onSignIn}
                    className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-xs font-semibold text-neutral-800 bg-neutral-100 hover:bg-neutral-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="currentColor"
                        d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z"
                      />
                    </svg>
                    Register Faster with Google
                  </button>
                </form>
              ) : (
                <form onSubmit={handleResidentEmailSignIn} className="space-y-4">
                  {signInError && (
                    <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
                      {signInError}
                    </div>
                  )}
                  {signInInfo && (
                    <div className="p-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
                      {signInInfo}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-neutral-700 mb-1">
                      Registered Email Address *
                    </label>
                    <input
                      type="email"
                      required
                      value={signInEmail}
                      onChange={(e) => setSignInEmail(e.target.value)}
                      placeholder="resident@example.com"
                      autoComplete="email"
                      className="w-full px-3.5 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-medium text-neutral-700">
                        Password *
                      </label>
                      <button
                        type="button"
                        onClick={handleForgotPassword}
                        disabled={signInBusy}
                        className="text-[11px] font-medium text-[#0F3D2E] hover:underline cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        type={signInShowPassword ? 'text' : 'password'}
                        required
                        value={signInPassword}
                        onChange={(e) => setSignInPassword(e.target.value)}
                        placeholder="Enter your password"
                        autoComplete="current-password"
                        className="w-full pl-3.5 pr-10 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]"
                      />
                      <button
                        type="button"
                        onClick={() => setSignInShowPassword((v) => !v)}
                        aria-label={signInShowPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-neutral-900 cursor-pointer"
                      >
                        {signInShowPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={signInBusy}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0F3D2E] hover:bg-[#14532D] rounded-lg transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    <Lock className="w-4 h-4 shrink-0" />
                    {signInBusy ? 'Signing In...' : 'Sign In to Resident Portal'}
                  </button>

                  <div className="relative py-1 flex items-center">
                    <div className="flex-1 border-t border-neutral-200" />
                    <span className="px-3 text-[11px] text-neutral-400">or</span>
                    <div className="flex-1 border-t border-neutral-200" />
                  </div>

                  <button
                    type="button"
                    onClick={onSignIn}
                    className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-xs font-semibold text-neutral-800 bg-neutral-100 hover:bg-neutral-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="currentColor"
                        d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z"
                      />
                    </svg>
                    Sign in with Google
                  </button>
                </form>
              )}
            </>
          ) : (
            <>
              <div className="space-y-2">
                <h1 className="text-2xl font-bold text-neutral-900 tracking-tight text-balance">
                  Estate Dues &amp; Payment Management
                </h1>
                <p className="text-sm text-neutral-600 leading-relaxed">
                  Sign in with your authorized administrator Google account to manage residents, approve self-service submissions, record Security Dues, Development Fees, and Road Levy in Nigerian Naira (₦), and issue PDF receipts.
                </p>
              </div>

              {portalMode === 'resident' && !publicConfig.enabled && (
                <div className="p-3 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg">
                  Resident self-registration is currently disabled. Contact estate management to enable it in Settings.
                </div>
              )}

              {authError && (
                <div className="p-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
                  {authError}
                </div>
              )}

              <button
                type="button"
                onClick={onSignIn}
                className="w-full inline-flex items-center justify-center gap-3 px-5 py-3 text-sm font-semibold text-white bg-[#0F3D2E] hover:bg-[#14532D] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z"
                  />
                </svg>
                Sign in with Google
              </button>

              {publicConfig.enabled && (
                <p className="text-xs text-center text-neutral-500">
                  Are you a resident?{' '}
                  <button
                    type="button"
                    onClick={() => setPortalMode('resident')}
                    className="font-medium text-[#0F3D2E] hover:underline cursor-pointer"
                  >
                    Open Resident Portal &amp; Registration here
                  </button>
                </p>
              )}
            </>
          )}

          <div className="pt-3 border-t border-neutral-100 flex items-center justify-between text-xs text-neutral-500">
            <span>Security Dues</span>
            <span aria-hidden="true">·</span>
            <span>Development Fees</span>
            <span aria-hidden="true">·</span>
            <span>Road Levy</span>
          </div>
        </div>
      </main>

      <footer className="max-w-5xl w-full mx-auto py-4 text-xs text-neutral-400 text-center">
        {portalMode === 'resident' && publicConfig.enabled
          ? `${displayEstateName} Resident Portal`
          : 'Authorized Estate Administration Portal'}
      </footer>
    </div>
  );
}
