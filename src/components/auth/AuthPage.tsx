import React, { useState } from 'react';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  updateProfile,
} from 'firebase/auth';
import { Lock, Mail, ShieldCheck, User as UserIcon } from 'lucide-react';
import { auth } from '../../config/firebase';
import { ensureUserProfile } from '../../services/firestoreService';

type AuthMode = 'signin' | 'signup';

function friendlyAuthError(err: unknown, fallback: string): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Please check and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 6 characters.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes and try again.';
    case 'auth/network-request-failed':
      return 'Network error. Check your internet connection and try again.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Sign-in was cancelled. Please try again.';
    case 'auth/popup-blocked':
      return 'Pop-up was blocked by your browser. Please allow pop-ups and try again.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Please contact support.';
    default:
      return err instanceof Error && err.message ? err.message : fallback;
  }
}

export function AuthPage({
  siteName,
  onToast,
}: {
  siteName: string;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [mode, setMode] = useState<AuthMode>('signin');

  const [emailFullName, setEmailFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!auth) return;

    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }

    if (password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }

    if (mode === 'signup') {
      if (emailFullName.trim().length < 2) {
        setErrorMsg('Full Name must be at least 2 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Passwords do not match.');
        return;
      }
    }

    setBusy(true);
    try {
      if (mode === 'signup') {
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        await updateProfile(cred.user, { displayName: emailFullName.trim() });
        await ensureUserProfile(cred.user, emailFullName.trim());
        onToast('success', 'Account created successfully!');
      } else {
        const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
        await ensureUserProfile(cred.user);
        onToast('success', 'Welcome back!');
      }
    } catch (err) {
      setErrorMsg(friendlyAuthError(err, 'Authentication failed. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async () => {
    setErrorMsg(null);
    if (!auth) return;
    if (!email.trim()) {
      setErrorMsg('Enter your email address first to receive a password reset link.');
      return;
    }
    setBusy(true);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      onToast('success', `Password reset email sent to ${email.trim()}.`);
    } catch (err) {
      setErrorMsg(friendlyAuthError(err, 'Failed to send password reset email.'));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    if (!auth) return;
    setBusy(true);
    const provider = new GoogleAuthProvider();
    try {
      const cred = await signInWithPopup(auth, provider);
      await ensureUserProfile(cred.user);
      onToast('success', 'Signed in with Google.');
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        try {
          await signInWithRedirect(auth, provider);
          return;
        } catch (redirectErr) {
          setErrorMsg(friendlyAuthError(redirectErr, 'Google Sign-In redirect failed.'));
          return;
        }
      }
      setErrorMsg(friendlyAuthError(err, 'Google Sign-In failed.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#090B10] text-[#F8FAFC] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md space-y-6">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-[#131620] border border-[#282E42] text-[#F59E0B] mx-auto">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">
            {siteName || 'BIBEK TOPUP CENTER'}
          </h1>
          <p className="text-sm text-[#94A3B8]">
            {mode === 'signin'
              ? 'Sign in to access instant top-ups, vouchers, and your wallet'
              : 'Create your customer account to start ordering in NPR'}
          </p>
        </div>

        {/* Auth Card */}
        <div className="rounded-2xl bg-[#131620] border border-[#282E42] p-5 sm:p-6 space-y-5 shadow-xl">
          {/* Sign In / Sign Up Mode Toggle */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#090B10] border border-[#282E42]">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setErrorMsg(null);
              }}
              className={`py-2 text-sm font-semibold rounded-lg transition-colors ${
                mode === 'signin'
                  ? 'bg-[#F59E0B] text-[#090B10]'
                  : 'text-[#94A3B8] hover:text-[#F8FAFC]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setErrorMsg(null);
              }}
              className={`py-2 text-sm font-semibold rounded-lg transition-colors ${
                mode === 'signup'
                  ? 'bg-[#F59E0B] text-[#090B10]'
                  : 'text-[#94A3B8] hover:text-[#F8FAFC]'
              }`}
            >
              Sign Up
            </button>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl bg-[#E11D48]/15 border border-[#E11D48]/40 px-3.5 py-2.5 text-xs text-rose-200 leading-relaxed"
            >
              {errorMsg}
            </div>
          )}

          {/* Email & Password Auth */}
          <form onSubmit={handleEmailSubmit} className="space-y-3.5">
            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1">
                  Full Name
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={emailFullName}
                    onChange={(e) => setEmailFullName(e.target.value)}
                    placeholder="Bibek Gurung"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#090B10] border border-[#282E42] text-sm text-[#F8FAFC] placeholder:text-slate-600 focus:outline-none focus:border-[#F59E0B]"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#94A3B8] mb-1">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="player@example.com"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#090B10] border border-[#282E42] text-sm text-[#F8FAFC] placeholder:text-slate-600 focus:outline-none focus:border-[#F59E0B]"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-[#94A3B8]">Password</label>
                {mode === 'signin' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleForgotPassword}
                    className="text-xs text-[#F59E0B] hover:underline disabled:opacity-50"
                  >
                    Forgot Password?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#090B10] border border-[#282E42] text-sm text-[#F8FAFC] placeholder:text-slate-600 focus:outline-none focus:border-[#F59E0B]"
                />
              </div>
            </div>

            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1">
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#090B10] border border-[#282E42] text-sm text-[#F8FAFC] placeholder:text-slate-600 focus:outline-none focus:border-[#F59E0B]"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-3 rounded-xl bg-[#F59E0B] text-[#090B10] font-bold text-sm hover:bg-amber-400 disabled:opacity-50 transition-colors"
            >
              {busy
                ? 'Please wait...'
                : mode === 'signin'
                  ? 'Sign In with Email'
                  : 'Create Account'}
            </button>
          </form>

          {/* Divider */}
          <div className="relative flex items-center py-1">
            <div className="grow border-t border-[#282E42]" />
            <span className="shrink mx-3 text-[11px] font-medium text-[#94A3B8]">OR</span>
            <div className="grow border-t border-[#282E42]" />
          </div>

          {/* Sign in with Google */}
          <button
            type="button"
            disabled={busy}
            onClick={handleGoogleSignIn}
            className="w-full py-2.5 px-4 rounded-xl bg-[#1C2130] border border-[#282E42] hover:border-slate-500 text-sm font-semibold text-[#F8FAFC] flex items-center justify-center gap-2.5 transition-colors disabled:opacity-50"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 5.04c1.94 0 3.68.67 5.05 1.97l3.77-3.77C18.54 1.12 15.52 0 12 0 7.31 0 3.26 2.69 1.29 6.61l4.41 3.42C6.74 6.95 9.15 5.04 12 5.04z"
              />
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.52-1.14 2.81-2.42 3.68l3.87 3c2.26-2.09 3.57-5.17 3.57-8.92z"
              />
              <path
                fill="#FBBC05"
                d="M5.7 14.03a7.17 7.17 0 0 1 0-4.06L1.29 6.55a12 12 0 0 0 0 10.9l4.41-3.42z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.16-4.06 1.16-2.85 0-5.26-1.91-6.3-4.51l-4.41 3.42C3.26 21.31 7.31 24 12 24z"
              />
            </svg>
            <span>Sign in with Google</span>
          </button>
        </div>
      </div>
    </div>
  );
}
