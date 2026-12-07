import { ShieldCheck, LogOut, Lock } from 'lucide-react';
import type { User } from '../lib/firebase';

interface AuthGateProps {
  loading: boolean;
  user: User | null;
  isAuthorized: boolean;
  authError: string | null;
  estateName: string;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function AuthGate({
  loading,
  user,
  isAuthorized,
  authError,
  estateName,
  onSignIn,
  onSignOut,
}: AuthGateProps) {
  if (loading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 mx-auto border-2 border-[#0F3D2E] border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-neutral-600">Verifying administrator session...</p>
        </div>
      </div>
    );
  }

  if (user && !isAuthorized) {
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
              Ask the primary estate administrator to add your email in Settings under Authorized Administrators.
            </p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-neutral-800 bg-neutral-100 hover:bg-neutral-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            Sign Out & Switch Account
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white flex flex-col justify-between p-6">
      <header className="max-w-5xl w-full mx-auto flex items-center justify-between py-2 border-b border-neutral-200">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#0F3D2E] flex items-center justify-center text-[#D4AF37]">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <span className="font-display font-semibold text-neutral-900 tracking-tight whitespace-nowrap">
            {estateName}
          </span>
        </div>
        <span className="text-xs text-neutral-500 whitespace-nowrap">
          Estate Dues Ledger
        </span>
      </header>

      <main className="max-w-md w-full mx-auto my-auto py-12">
        <div className="bg-white border border-neutral-200 rounded-xl p-8 space-y-6">
          <div className="h-1 w-12 bg-[#B48A3E] rounded-sm" />
          <div className="space-y-2">
            <h1 className="text-2xl font-bold text-neutral-900 tracking-tight text-balance">
              Estate Dues & Payment Management
            </h1>
            <p className="text-sm text-neutral-600 leading-relaxed">
              Sign in with your authorized administrator Google account to manage residents, record Security Dues, Development Fees, and Road Levy in Nigerian Naira (₦), issue PDF receipts, and export reports.
            </p>
          </div>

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
        Authorized Estate Administration Portal
      </footer>
    </div>
  );
}
