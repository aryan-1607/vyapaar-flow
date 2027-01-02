import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, Edit2, Eye, EyeOff, Mail, Send, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { authApi } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { useI18n } from '../../i18n/I18nContext';
import { getErrorMessage } from '../../utils/errors';

export function VerifyEmail() {
  const { user, setUser } = useAuth();
  const { isHindi } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();

  const initialTarget = user?.pendingEmail || user?.email || '';
  const [editingEmail, setEditingEmail] = useState(false);
  const [emailInput, setEmailInput] = useState(initialTarget);
  const [otpTargetEmail, setOtpTargetEmail] = useState(initialTarget);
  const [otpDispatched, setOtpDispatched] = useState(false);
  const [digits, setDigits] = useState(() => Array(8).fill(''));
  const [showOtp, setShowOtp] = useState(false);
  const [resendSeconds, setResendSeconds] = useState(0);
  const [serverError, setServerError] = useState('');
  const inputRefs = useRef([]);
  const autoSentRef = useRef(false);

  useEffect(() => {
    document.title = 'Verify Email — VyaparFlow';
  }, []);

  useEffect(() => {
    if (resendSeconds <= 0) return;
    const t = setTimeout(() => setResendSeconds((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendSeconds]);

  const sendOtpMutation = useMutation({
    mutationFn: (targetEmail) => authApi.sendOtp({ email: targetEmail }),
    onSuccess: (res) => {
      setServerError('');
      setOtpTargetEmail(res.email);
      setEditingEmail(false);
      setOtpDispatched(true);
      setDigits(Array(8).fill(''));
      setResendSeconds(res.cooldownSeconds || 60);
      toast.success(`8-digit verification code sent to ${res.email}`);
      setTimeout(() => inputRefs.current[0]?.focus(), 50);
    },
    onError: (err) => {
      const msg = getErrorMessage(err);
      setServerError(msg);
      if (err?.retryAfterSeconds) {
        setResendSeconds(err.retryAfterSeconds);
      }
      toast.error(msg);
    },
  });

  useEffect(() => {
    if (autoSentRef.current) return;
    if (!user?.emailVerified && initialTarget && (location.state?.autoSendOtp || !user?.onboardingCompleted)) {
      autoSentRef.current = true;
      sendOtpMutation.mutate(initialTarget);
      if (location.state?.autoSendOtp) {
        // Clear navigation state so manual refreshes don't re-send automatically
        navigate(location.pathname, { replace: true, state: {} });
      }
    }
  }, [location.state, location.pathname, navigate, user?.emailVerified, user?.onboardingCompleted, initialTarget]);

  const verifyOtpMutation = useMutation({
    mutationFn: (otp) => authApi.verifyOtp({ otp }),
    onSuccess: (updatedUser) => {
      setServerError('');
      setUser(updatedUser);
      toast.success('Email verified!');
      const canConfigOrg = ['owner', 'admin'].includes(updatedUser.role);
      if (canConfigOrg && !updatedUser.onboardingCompleted) {
        navigate('/onboarding/organization', { replace: true });
      } else {
        navigate('/dashboard', { replace: true });
      }
    },
    onError: (err) => {
      const msg = getErrorMessage(err);
      setServerError(msg);
      if (err?.code === 'OTP_INVALIDATED') {
        setDigits(Array(8).fill(''));
        setOtpDispatched(false);
      }
      toast.error(msg);
    },
  });

  const handleSendEmailSubmit = (e) => {
    e?.preventDefault();
    setServerError('');
    const trimmed = emailInput.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      toast.error('Please enter a valid email address');
      return;
    }
    sendOtpMutation.mutate(trimmed);
  };

  const handleDigitChange = (idx, val) => {
    const clean = val.replace(/\D/g, '');
    if (!clean) {
      setDigits((prev) => {
        const next = [...prev];
        next[idx] = '';
        return next;
      });
      return;
    }

    if (clean.length > 1) {
      const next = [...digits];
      for (let i = 0; i < clean.length && idx + i < 8; i += 1) {
        next[idx + i] = clean[i];
      }
      setDigits(next);
      const focusIdx = Math.min(7, idx + clean.length);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    setDigits((prev) => {
      const next = [...prev];
      next[idx] = clean;
      return next;
    });
    if (idx < 7) {
      inputRefs.current[idx + 1]?.focus();
    }
  };

  const handleDigitKeyDown = (idx, e) => {
    if (e.key === 'Backspace' && !digits[idx] && idx > 0) {
      inputRefs.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && idx > 0) {
      inputRefs.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowRight' && idx < 7) {
      inputRefs.current[idx + 1]?.focus();
    }
  };

  const handlePaste = (e) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 8);
    if (!pasted) return;
    e.preventDefault();
    const next = Array(8).fill('');
    for (let i = 0; i < pasted.length; i += 1) next[i] = pasted[i];
    setDigits(next);
    inputRefs.current[Math.min(7, pasted.length - 1)]?.focus();
  };

  const otpValue = digits.join('');
  const canVerify = otpValue.length === 8 && !verifyOtpMutation.isPending;

  const handleVerifySubmit = (e) => {
    e.preventDefault();
    if (!canVerify) return;
    setServerError('');
    verifyOtpMutation.mutate(otpValue);
  };

  return (
    <div className="mx-auto max-w-xl">
      <div className="card overflow-hidden shadow-md">
        <div className="border-b border-slate-100 dark:border-slate-800 bg-gradient-to-r from-indigo-600 to-violet-600 px-6 py-5 text-white">
          <div className="flex items-center gap-4">
            {user?.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.name}
                className="h-12 w-12 rounded-full border-2 border-white/40 object-cover"
              />
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-white/30 bg-white/15 dark:bg-slate-900 text-base font-bold">
                {(user?.name || 'U').charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-medium text-indigo-100">{isHindi ? 'सुरक्षा सत्यापन' : 'Security Verification'}</p>
              <h1 className="truncate text-lg font-bold">{isHindi ? `स्वागत है, ${user?.name}!` : `Welcome, ${user?.name}!`}</h1>
              <p className="truncate text-xs text-indigo-100">{otpTargetEmail || user?.email}</p>
            </div>
          </div>
        </div>

        <div className="p-6 sm:p-8">
          {user?.pendingEmail && (
            <div className="mb-4 rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/15 px-3.5 py-2.5 text-sm text-amber-800 dark:text-amber-300">
              {isHindi ? (
                <>लंबित ईमेल बदलाव: <span className="font-medium">{user.email}</span> से बदलने के लिए <span className="font-semibold">{user.pendingEmail}</span> सत्यापित करें।</>
              ) : (
                <>Pending email change: verify <span className="font-semibold">{user.pendingEmail}</span> to switch from{' '}<span className="font-medium">{user.email}</span>.</>
              )}
            </div>
          )}

          {serverError && (
            <div className="mb-4 rounded-lg border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/15 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300">
              <p>{serverError}</p>
            </div>
          )}

          {editingEmail ? (
            <form onSubmit={handleSendEmailSubmit} className="space-y-5">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                  <Mail className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {isHindi ? 'सत्यापन ईमेल बदलें' : 'Change verification email'}
                  </h2>
                  <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                    {isHindi
                      ? 'वह ईमेल पता दर्ज करें जहाँ आप 8-अंकों का सत्यापन कोड प्राप्त करना चाहते हैं।'
                      : 'Enter the email address where you want to receive the 8-digit verification code.'}
                  </p>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
                  {isHindi ? 'ईमेल पता' : 'Email address'}
                </label>
                <input
                  type="email"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="you@company.com"
                  className="input"
                  autoFocus
                />
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setEditingEmail(false);
                    setServerError('');
                  }}
                  className="btn-secondary"
                >
                  {isHindi ? 'रद्द करें' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={sendOtpMutation.isPending || resendSeconds > 0}
                  className="btn-primary flex-1 py-2.5"
                >
                  {sendOtpMutation.isPending
                    ? (isHindi ? 'OTP भेजा जा रहा है...' : 'Sending OTP...')
                    : resendSeconds > 0
                      ? (isHindi ? `${resendSeconds} सेकंड रुकें` : `Wait ${resendSeconds}s`)
                      : (isHindi ? '8-अंकों का OTP भेजें' : 'Send 8-Digit OTP')}
                </button>
              </div>
            </form>
          ) : !otpDispatched ? (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Verify your email address</h2>
                    <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                      Click the button below to send an 8-digit verification code to{' '}
                      <span className="font-semibold text-slate-800 dark:text-slate-200">{otpTargetEmail}</span>.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEmailInput(otpTargetEmail);
                    setEditingEmail(true);
                    setServerError('');
                  }}
                  className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-500"
                >
                  <Edit2 className="h-3.5 w-3.5" />
                  Edit
                </button>
              </div>

              <button
                type="button"
                disabled={sendOtpMutation.isPending || resendSeconds > 0}
                onClick={() => sendOtpMutation.mutate(otpTargetEmail)}
                className="btn-primary w-full py-2.5"
              >
                <Send className="h-4 w-4" />
                {sendOtpMutation.isPending
                  ? 'Sending OTP...'
                  : resendSeconds > 0
                    ? `Resend available in ${resendSeconds}s`
                    : 'Send 8-Digit Verification Code'}
              </button>
            </div>
          ) : (
            <form onSubmit={handleVerifySubmit} className="space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {isHindi ? 'अपना 8-अंकों का कोड दर्ज करें' : 'Enter your 8-digit code'}
                    </h2>
                    <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                      {isHindi ? (
                        <>सत्यापन कोड <span className="font-semibold text-slate-800 dark:text-slate-200">{otpTargetEmail}</span> पर भेजा गया है। अपना इनबॉक्स (या स्पैम फ़ोल्डर) जांचें।</>
                      ) : (
                        <>A verification code was sent to{' '}<span className="font-semibold text-slate-800 dark:text-slate-200">{otpTargetEmail}</span>. Check your inbox (or spam folder).</>
                      )}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEmailInput(otpTargetEmail);
                    setEditingEmail(true);
                    setServerError('');
                  }}
                  className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-500"
                >
                  <Edit2 className="h-3.5 w-3.5" />
                  {isHindi ? 'बदलें' : 'Edit'}
                </button>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label className="block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    {isHindi ? '8-अंकों का ईमेल OTP' : '8-Digit Email OTP'}
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowOtp((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300"
                  >
                    {showOtp ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    {showOtp ? (isHindi ? 'छुपाएं' : 'Hide') : (isHindi ? 'दिखाएं' : 'Show')}
                  </button>
                </div>
                <div className="grid grid-cols-8 gap-1.5 sm:gap-2.5" onPaste={handlePaste}>
                  {digits.map((digit, idx) => (
                    <input
                      key={idx}
                      ref={(el) => {
                        inputRefs.current[idx] = el;
                      }}
                      type={showOtp ? 'text' : 'password'}
                      inputMode="numeric"
                      autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                      maxLength={8}
                      value={digit}
                      onChange={(e) => handleDigitChange(idx, e.target.value)}
                      onKeyDown={(e) => handleDigitKeyDown(idx, e)}
                      aria-label={`OTP digit ${idx + 1}`}
                      className="h-12 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-center text-lg font-bold text-slate-900 dark:text-slate-100 shadow-2xs transition focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    />
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>{isHindi ? 'ईमेल नहीं मिला?' : "Didn't receive the email?"}</span>
                {resendSeconds > 0 ? (
                  <span className="font-medium text-slate-600 dark:text-slate-400">
                    {isHindi ? `${resendSeconds} सेकंड में OTP फिर से भेजें` : `Resend OTP in ${resendSeconds}s`}
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={sendOtpMutation.isPending}
                    onClick={() => sendOtpMutation.mutate(otpTargetEmail)}
                    className="font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-500"
                  >
                    {sendOtpMutation.isPending
                      ? (isHindi ? 'भेजा जा रहा है...' : 'Sending...')
                      : (isHindi ? 'OTP फिर से भेजें' : 'Resend OTP')}
                  </button>
                )}
              </div>

              <button type="submit" disabled={!canVerify} className="btn-primary w-full py-2.5">
                <CheckCircle2 className="h-4 w-4" />
                {verifyOtpMutation.isPending
                  ? (isHindi ? 'सत्यापित हो रहा है...' : 'Verifying...')
                  : (isHindi ? 'सत्यापित करें और आगे बढ़ें' : 'Verify & Continue')}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
