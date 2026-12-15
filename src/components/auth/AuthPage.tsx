import React, { useEffect, useRef, useState } from 'react';
import {
  ConfirmationResult,
  GoogleAuthProvider,
  RecaptchaVerifier,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  signInWithRedirect,
  updateProfile,
} from 'firebase/auth';
import {
  ArrowLeft,
  ChevronDown,
  Lock,
  Mail,
  Phone,
  Search,
  ShieldCheck,
  User as UserIcon,
  X,
} from 'lucide-react';
import { auth } from '../../config/firebase';
import { COUNTRY_DIAL_CODES, type CountryDialCode } from '../../data/countries';
import { ensureUserProfile } from '../../services/firestoreService';
import { normalizePhoneToE164 } from '../../utils/format';

type AuthMethod = 'phone' | 'email';
type AuthMode = 'signin' | 'signup';

export function AuthPage({
  siteName,
  onToast,
}: {
  siteName: string;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [method, setMethod] = useState<AuthMethod>('phone');

  // Phone OTP state
  const [selectedCountry, setSelectedCountry] = useState<CountryDialCode>(
    COUNTRY_DIAL_CODES[0]
  );
  const [customDialCode, setCustomDialCode] = useState('');
  const [showCountryModal, setShowCountryModal] = useState(false);
  const [countrySearch, setCountrySearch] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [phoneFullName, setPhoneFullName] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [resendSeconds, setResendSeconds] = useState(0);
  const [confirmationResult, setConfirmationResult] =
    useState<ConfirmationResult | null>(null);
  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);
  const recaptchaContainerId = 'bibek-recaptcha-container';

  // Email Auth state
  const [emailFullName, setEmailFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (resendSeconds <= 0) return;
    const timer = setInterval(() => {
      setResendSeconds((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendSeconds]);

  useEffect(() => {
    return () => {
      if (recaptchaRef.current) {
        try {
          recaptchaRef.current.clear();
        } catch {
          // ignore cleanup
        }
        recaptchaRef.current = null;
      }
    };
  }, []);

  const activeDialCode = customDialCode.trim()
    ? customDialCode.trim().startsWith('+')
      ? customDialCode.trim()
      : `+${customDialCode.trim()}`
    : selectedCountry.dialCode;

  const getOrCreateRecaptcha = () => {
    if (!auth) throw new Error('Firebase Auth is not configured.');
    if (recaptchaRef.current) {
      try {
        recaptchaRef.current.clear();
      } catch {
        // ignore
      }
      recaptchaRef.current = null;
    }
    const verifier = new RecaptchaVerifier(auth, recaptchaContainerId, {
      size: 'invisible',
    });
    recaptchaRef.current = verifier;
    return verifier;
  };

  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg(null);
    if (!auth) return;

    const e164 = normalizePhoneToE164(activeDialCode, phoneInput);
    if (!/^\+[1-9][0-9]{6,14}$/.test(e164)) {
      setErrorMsg('Please enter a valid phone number (e.g. 98XXXXXXXX for Nepal).');
      return;
    }

    setBusy(true);
    try {
      const verifier = getOrCreateRecaptcha();
      const result = await signInWithPhoneNumber(auth, e164, verifier);
      setConfirmationResult(result);
      setOtpSent(true);
      setResendSeconds(60);
      onToast('success', `OTP verification code sent to ${e164}.`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to send OTP.';
      setErrorMsg(message);
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!confirmationResult) {
      setErrorMsg('Session expired. Please request a new OTP.');
      return;
    }
    if (otpCode.trim().length !== 6) {
      setErrorMsg('Enter the 6-digit OTP code.');
      return;
    }

    setBusy(true);
    try {
      const cred = await confirmationResult.confirm(otpCode.trim());
      if (mode === 'signup' && phoneFullName.trim().length >= 2) {
        await updateProfile(cred.user, { displayName: phoneFullName.trim() });
      }
      await ensureUserProfile(cred.user, phoneFullName);
      onToast('success', 'Signed in successfully!');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Invalid OTP code.';
      setErrorMsg(message);
    } finally {
      setBusy(false);
    }
  };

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
      const message = err instanceof Error ? err.message : 'Authentication failed.';
      setErrorMsg(message);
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
      setErrorMsg(err instanceof Error ? err.message : 'Failed to send password reset email.');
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
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        await signInWithRedirect(auth, provider);
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setBusy(false);
    }
  };

  const filteredCountries = COUNTRY_DIAL_CODES.filter((c) => {
    const q = countrySearch.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.dialCode.includes(q) ||
      c.iso.toLowerCase().includes(q)
    );
  });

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

          {/* Method Switcher (Phone OTP vs Email) */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setMethod('phone');
                setErrorMsg(null);
              }}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-semibold transition-colors ${
                method === 'phone'
                  ? 'bg-[#1C2130] border-[#F59E0B] text-[#F59E0B]'
                  : 'bg-[#090B10] border-[#282E42] text-[#94A3B8] hover:text-white'
              }`}
            >
              <Phone className="w-4 h-4" />
              <span>Phone OTP</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMethod('email');
                setErrorMsg(null);
              }}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-semibold transition-colors ${
                method === 'email'
                  ? 'bg-[#1C2130] border-[#F59E0B] text-[#F59E0B]'
                  : 'bg-[#090B10] border-[#282E42] text-[#94A3B8] hover:text-white'
              }`}
            >
              <Mail className="w-4 h-4" />
              <span>Email & Password</span>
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

          {/* METHOD 1: PHONE OTP */}
          {method === 'phone' && (
            <>
              {!otpSent ? (
                <form onSubmit={handleSendOtp} className="space-y-4">
                  {mode === 'signup' && (
                    <div>
                      <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                        Full Name (Optional)
                      </label>
                      <div className="relative">
                        <UserIcon className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={phoneFullName}
                          onChange={(e) => setPhoneFullName(e.target.value)}
                          placeholder="Your full name"
                          className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#090B10] border border-[#282E42] text-sm text-[#F8FAFC] placeholder:text-slate-600 focus:outline-none focus:border-[#F59E0B]"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                      Phone Number
                    </label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setShowCountryModal(true)}
                        className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#1C2130] border border-[#282E42] text-sm font-medium text-[#F8FAFC] hover:border-[#F59E0B] transition-colors"
                      >
                        <span>{selectedCountry.flag}</span>
                        <span className="font-mono text-xs">{activeDialCode}</span>
                        <ChevronDown className="w-3.5 h-3.5 text-[#94A3B8]" />
                      </button>

                      <input
                        type="tel"
                        required
                        value={phoneInput}
                        onChange={(e) => setPhoneInput(e.target.value)}
                        placeholder="98XXXXXXXX"
                        className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-[#090B10] border border-[#282E42] text-sm font-mono text-[#F8FAFC] placeholder:text-slate-600 focus:outline-none focus:border-[#F59E0B]"
                      />
                    </div>
                    <p className="text-[11px] text-[#94A3B8] mt-1.5">
                      Default Nepal (+977). Leading zeros are automatically normalized.
                    </p>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-3 rounded-xl bg-[#F59E0B] text-[#090B10] font-bold text-sm hover:bg-amber-400 disabled:opacity-50 transition-colors"
                  >
                    {busy ? 'Sending OTP...' : 'Send 6-Digit OTP'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="space-y-4">
                  <div className="flex items-center justify-between text-xs text-[#94A3B8]">
                    <span>
                      Code sent to{' '}
                      <strong className="font-mono text-[#F8FAFC]">
                        {normalizePhoneToE164(activeDialCode, phoneInput)}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setOtpSent(false);
                        setOtpCode('');
                        setErrorMsg(null);
                      }}
                      className="inline-flex items-center gap-1 text-[#F59E0B] hover:underline font-medium"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      Change Number
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                      6-Digit Verification Code
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/[^0-9]/g, ''))}
                      placeholder="123456"
                      className="w-full px-4 py-3 rounded-xl bg-[#090B10] border border-[#282E42] text-center font-mono text-xl tracking-[0.4em] text-[#F8FAFC] focus:outline-none focus:border-[#F59E0B]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy || otpCode.length !== 6}
                    className="w-full py-3 rounded-xl bg-[#10B981] text-[#090B10] font-bold text-sm hover:bg-emerald-400 disabled:opacity-50 transition-colors"
                  >
                    {busy ? 'Verifying...' : 'Verify & Continue'}
                  </button>

                  <div className="text-center">
                    <button
                      type="button"
                      disabled={resendSeconds > 0 || busy}
                      onClick={() => handleSendOtp()}
                      className="text-xs font-medium text-[#94A3B8] hover:text-[#F59E0B] disabled:opacity-50"
                    >
                      {resendSeconds > 0
                        ? `Resend OTP in ${resendSeconds}s`
                        : 'Resend OTP Code'}
                    </button>
                  </div>
                </form>
              )}
            </>
          )}

          {/* METHOD 2: EMAIL & PASSWORD */}
          {method === 'email' && (
            <form onSubmit={handleEmailSubmit} className="space-y-3.5">
              {mode === 'signup' && (
                <div>
                  <label className="block text-xs font-medium text-[#94A3B8] mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={emailFullName}
                    onChange={(e) => setEmailFullName(e.target.value)}
                    placeholder="Bibek Gurung"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#090B10] border border-[#282E42] text-sm text-[#F8FAFC] focus:outline-none focus:border-[#F59E0B]"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="player@example.com"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#090B10] border border-[#282E42] text-sm text-[#F8FAFC] focus:outline-none focus:border-[#F59E0B]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-[#94A3B8]">Password</label>
                  {mode === 'signin' && (
                    <button
                      type="button"
                      onClick={handleForgotPassword}
                      className="text-xs text-[#F59E0B] hover:underline"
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
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#090B10] border border-[#282E42] text-sm text-[#F8FAFC] focus:outline-none focus:border-[#F59E0B]"
                  />
                </div>
              </div>

              {mode === 'signup' && (
                <div>
                  <label className="block text-xs font-medium text-[#94A3B8] mb-1">
                    Confirm Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#090B10] border border-[#282E42] text-sm text-[#F8FAFC] focus:outline-none focus:border-[#F59E0B]"
                  />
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
          )}

          {/* Divider */}
          <div className="relative flex items-center py-1">
            <div className="grow border-t border-[#282E42]" />
            <span className="shrink mx-3 text-[11px] font-medium text-[#94A3B8]">OR</span>
            <div className="grow border-t border-[#282E42]" />
          </div>

          {/* METHOD 3: GOOGLE SIGN-IN */}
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

          <div id={recaptchaContainerId} />
        </div>
      </div>

      {/* Country Dial Code Search Modal */}
      {showCountryModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Select Country Dial Code"
        >
          <div className="bg-[#131620] border border-[#282E42] rounded-2xl max-w-md w-full overflow-hidden shadow-2xl flex flex-col max-h-[82vh]">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#282E42]">
              <h2 className="text-sm font-bold text-[#F8FAFC]">Select Country Dial Code</h2>
              <button
                type="button"
                onClick={() => setShowCountryModal(false)}
                className="p-1 rounded-lg text-[#94A3B8] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-3 border-b border-[#282E42]">
              <div className="relative">
                <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={countrySearch}
                  onChange={(e) => setCountrySearch(e.target.value)}
                  placeholder="Search country or +dial code..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] text-sm text-[#F8FAFC] focus:outline-none focus:border-[#F59E0B]"
                />
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={customDialCode}
                  onChange={(e) => setCustomDialCode(e.target.value)}
                  placeholder="Custom dial code (e.g. +977)"
                  className="flex-1 px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] text-xs font-mono text-[#F8FAFC] focus:outline-none focus:border-[#F59E0B]"
                />
                {customDialCode && (
                  <button
                    type="button"
                    onClick={() => setShowCountryModal(false)}
                    className="px-3 py-2 rounded-xl bg-[#F59E0B] text-[#090B10] text-xs font-bold"
                  >
                    Use
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-y-auto divide-y divide-[#282E42]/60">
              {filteredCountries.map((c) => (
                <button
                  key={`${c.iso}_${c.dialCode}`}
                  type="button"
                  onClick={() => {
                    setSelectedCountry(c);
                    setCustomDialCode('');
                    setShowCountryModal(false);
                  }}
                  className="w-full flex items-center justify-between px-5 py-3 text-left hover:bg-[#1C2130] transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <span className="text-lg">{c.flag}</span>
                    <div>
                      <p className="text-sm font-medium text-[#F8FAFC]">{c.name}</p>
                      <p className="text-[11px] text-[#94A3B8]">{c.iso}</p>
                    </div>
                  </div>
                  <span className="font-mono text-sm font-semibold text-[#F59E0B]">
                    {c.dialCode}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
