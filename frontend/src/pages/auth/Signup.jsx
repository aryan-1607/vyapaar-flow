import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useAuth } from '../../auth/AuthContext';
import { getOnboardingRedirect } from '../../auth/guards';
import { FormField } from '../../components/FormField';
import { SocialAuthButtons } from '../../components/SocialAuthButtons';
import { getErrorMessage } from '../../utils/errors';

const COUNTRY_CODES = [
  { code: '+91', flag: '🇮🇳' },
  { code: '+1', flag: '🇺🇸' },
  { code: '+44', flag: '🇬🇧' },
  { code: '+971', flag: '🇦🇪' },
  { code: '+65', flag: '🇸🇬' },
  { code: '+61', flag: '🇦🇺' },
  { code: '+49', flag: '🇩🇪' },
];

export function Signup() {
  const { signup } = useAuth();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState('');
  const [countryCode, setCountryCode] = useState('+91');

  useEffect(() => {
    document.title = 'Create Account — VyaparFlow';
  }, []);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({
    defaultValues: {
      ownerName: '',
      email: '',
      phone: '',
      password: '',
      confirmPassword: '',
    },
  });

  const passwordValue = watch('password');

  const onSubmit = async (values) => {
    setServerError('');
    try {
      const cleanedDigits = values.phone.replace(/\D/g, '');
      const fullPhone = `${countryCode}${cleanedDigits}`;
      const me = await signup({
        ownerName: values.ownerName.trim(),
        email: values.email.trim(),
        phone: fullPhone,
        password: values.password,
      });
      navigate(getOnboardingRedirect(me) || '/onboarding/verify-email', { replace: true });
    } catch (err) {
      setServerError(getErrorMessage(err));
    }
  };

  return (
    <div>
      <h2 className="mb-1 text-lg font-semibold text-slate-900 dark:text-slate-100">Create your account</h2>
      <p className="mb-5 text-sm text-slate-500 dark:text-slate-400">Enter your details to get started.</p>

      {serverError && (
        <div className="mb-4 rounded-lg border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/15 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300">
          {serverError}
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <FormField
          label="Full name"
          type="text"
          autoComplete="name"
          placeholder="e.g. Aryan Sharma"
          error={errors.ownerName?.message}
          {...register('ownerName', {
            required: 'Required',
            minLength: { value: 2, message: 'At least 2 characters' },
          })}
        />

        <FormField
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@company.com"
          error={errors.email?.message}
          {...register('email', { required: 'Required' })}
        />

        <div>
          <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">Mobile number</label>
          <div className="flex gap-2">
            <select
              value={countryCode}
              onChange={(e) => setCountryCode(e.target.value)}
              aria-label="Country code"
              className="input w-28 shrink-0"
            >
              {COUNTRY_CODES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.flag} {c.code}
                </option>
              ))}
            </select>
            <input
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              placeholder="98765 43210"
              className={`input flex-1 ${errors.phone ? 'input-error' : ''}`}
              {...register('phone', {
                required: 'Required',
                validate: (val) => {
                  const d = val.replace(/\D/g, '');
                  return (d.length >= 7 && d.length <= 15) || 'Enter a valid mobile number (7–15 digits)';
                },
              })}
            />
          </div>
          {errors.phone && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.phone.message}</p>}
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Used for account recovery &amp; order alerts.</p>
        </div>

        <FormField
          label="Password"
          type="password"
          autoComplete="new-password"
          placeholder="••••••••"
          hint="At least 8 characters"
          error={errors.password?.message}
          {...register('password', {
            required: 'Required',
            minLength: { value: 8, message: 'At least 8 characters' },
            maxLength: { value: 72, message: 'Maximum 72 characters' },
          })}
        />

        <FormField
          label="Confirm password"
          type="password"
          autoComplete="new-password"
          placeholder="••••••••"
          error={errors.confirmPassword?.message}
          {...register('confirmPassword', {
            required: 'Required',
            validate: (val) => val === passwordValue || 'Passwords do not match',
          })}
        />

        <button type="submit" disabled={isSubmitting} className="btn-primary w-full">
          {isSubmitting ? 'Creating account...' : 'Create Account'}
        </button>
      </form>

      <SocialAuthButtons mode="signup" />

      <p className="mt-5 text-center text-sm text-slate-600 dark:text-slate-400">
        Already have an account?{' '}
        <Link to="/login" className="font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-500">
          Login
        </Link>
      </p>
    </div>
  );
}
