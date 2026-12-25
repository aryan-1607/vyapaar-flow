import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { ArrowRight, Mail, Phone, UserRound } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { getOnboardingRedirect } from '../../auth/guards';
import { SocialAuthButtons } from '../../components/SocialAuthButtons';
import { getErrorMessage } from '../../utils/errors';
import { AuthField, PasswordField } from './AuthField';

const COUNTRY_CODES = [
  { code: '+91', flag: '🇮🇳' },
  { code: '+1', flag: '🇺🇸' },
  { code: '+44', flag: '🇬🇧' },
  { code: '+971', flag: '🇦🇪' },
  { code: '+65', flag: '🇸🇬' },
  { code: '+61', flag: '🇦🇺' },
  { code: '+49', flag: '🇩🇪' },
];

export function SignupForm({ interactive = true }) {
  const { signup } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [serverError, setServerError] = useState('');
  const [countryCode, setCountryCode] = useState('+91');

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
      if (!me?.emailVerified) {
        navigate('/onboarding/verify-email', { replace: true, state: { autoSendOtp: true } });
      } else {
        navigate(getOnboardingRedirect(me) || '/dashboard', { replace: true });
      }
    } catch (err) {
      setServerError(getErrorMessage(err));
    }
  };

  return (
    <div className="auth-form-pane">
      <h1 className="auth-form-heading">Create Account</h1>
      <p className="auth-form-sub">Create your account in a few quick steps.</p>

      {serverError && (
        <div className="auth-alert" role="alert">
          {serverError}
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="auth-form">
        <AuthField
          label="Full Name"
          type="text"
          autoComplete="name"
          placeholder="e.g. Aryan Sharma"
          icon={UserRound}
          error={errors.ownerName?.message}
          {...register('ownerName', {
            required: 'Required',
            minLength: { value: 2, message: 'At least 2 characters' },
          })}
        />

        <AuthField
          label="Work Email"
          type="email"
          autoComplete="email"
          placeholder="you@company.com"
          icon={Mail}
          error={errors.email?.message}
          {...register('email', { required: 'Required' })}
        />

        <AuthField
          label="Mobile number"
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          placeholder="98765 43210"
          icon={Phone}
          error={errors.phone?.message}
          prefix={
            <select
              value={countryCode}
              onChange={(e) => setCountryCode(e.target.value)}
              aria-label="Country code"
              className="auth-phone-prefix"
            >
              {COUNTRY_CODES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.flag} {c.code}
                </option>
              ))}
            </select>
          }
          {...register('phone', {
            required: 'Required',
            validate: (val) => {
              const d = val.replace(/\D/g, '');
              return (d.length >= 7 && d.length <= 15) || 'Enter a valid mobile number (7–15 digits)';
            },
          })}
        />

        <PasswordField
          label="Password"
          autoComplete="new-password"
          placeholder="At least 8 characters"
          error={errors.password?.message}
          {...register('password', {
            required: 'Required',
            minLength: { value: 8, message: 'At least 8 characters' },
            maxLength: { value: 72, message: 'Maximum 72 characters' },
          })}
        />

        <PasswordField
          label="Confirm password"
          autoComplete="new-password"
          placeholder="Re-enter your password"
          error={errors.confirmPassword?.message}
          {...register('confirmPassword', {
            required: 'Required',
            validate: (val) => val === passwordValue || 'Passwords do not match',
          })}
        />

        <button type="submit" disabled={isSubmitting} className="auth-submit">
          <span>{isSubmitting ? 'Creating account...' : 'Create Account'}</span>
          {!isSubmitting && <ArrowRight className="auth-btn-icon" aria-hidden="true" />}
        </button>
      </form>

      <SocialAuthButtons label="Or sign up with" disabled={isSubmitting || !interactive} />

      <p className="auth-alt">
        Already registered?{' '}
        <Link to="/login" state={location.state} className="auth-alt-link" tabIndex={interactive ? undefined : -1}>
          Sign in instead
        </Link>
      </p>
    </div>
  );
}
