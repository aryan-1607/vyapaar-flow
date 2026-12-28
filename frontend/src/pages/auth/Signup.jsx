import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { ArrowRight, Mail, Phone, UserRound } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { useI18n } from '../../i18n/I18nContext';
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
  const { isHindi } = useI18n();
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
      <h1 className="auth-form-heading">{isHindi ? 'खाता बनाएं' : 'Create Account'}</h1>
      <p className="auth-form-sub">
        {isHindi ? 'कुछ ही आसान चरणों में अपना खाता बनाएं।' : 'Create your account in a few quick steps.'}
      </p>

      {serverError && (
        <div className="auth-alert" role="alert">
          {serverError}
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="auth-form">
        <AuthField
          label={isHindi ? 'पूरा नाम' : 'Full Name'}
          type="text"
          autoComplete="name"
          placeholder={isHindi ? 'जैसे: राहुल वर्मा' : 'e.g. Rahul Verma'}
          icon={UserRound}
          error={errors.ownerName?.message}
          {...register('ownerName', {
            required: isHindi ? 'आवश्यक है' : 'Required',
            minLength: { value: 2, message: isHindi ? 'कम से कम 2 अक्षर' : 'At least 2 characters' },
          })}
        />

        <AuthField
          label={isHindi ? 'कार्य ईमेल' : 'Work Email'}
          type="email"
          autoComplete="email"
          placeholder="you@company.com"
          icon={Mail}
          error={errors.email?.message}
          {...register('email', { required: isHindi ? 'आवश्यक है' : 'Required' })}
        />

        <AuthField
          label={isHindi ? 'मोबाइल नंबर' : 'Mobile number'}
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
            required: isHindi ? 'आवश्यक है' : 'Required',
            validate: (val) => {
              const d = val.replace(/\D/g, '');
              return (
                (d.length >= 7 && d.length <= 15) ||
                (isHindi ? 'सही मोबाइल नंबर दर्ज करें (7–15 अंक)' : 'Enter a valid mobile number (7–15 digits)')
              );
            },
          })}
        />

        <PasswordField
          label={isHindi ? 'पासवर्ड' : 'Password'}
          autoComplete="new-password"
          placeholder={isHindi ? 'कम से कम 8 अक्षर' : 'At least 8 characters'}
          error={errors.password?.message}
          {...register('password', {
            required: isHindi ? 'आवश्यक है' : 'Required',
            minLength: { value: 8, message: isHindi ? 'कम से कम 8 अक्षर' : 'At least 8 characters' },
            maxLength: { value: 72, message: isHindi ? 'अधिकतम 72 अक्षर' : 'Maximum 72 characters' },
          })}
        />

        <PasswordField
          label={isHindi ? 'पासवर्ड की पुष्टि करें' : 'Confirm password'}
          autoComplete="new-password"
          placeholder={isHindi ? 'पासवर्ड दोबारा दर्ज करें' : 'Re-enter your password'}
          error={errors.confirmPassword?.message}
          {...register('confirmPassword', {
            required: isHindi ? 'आवश्यक है' : 'Required',
            validate: (val) =>
              val === passwordValue || (isHindi ? 'पासवर्ड मेल नहीं खाते' : 'Passwords do not match'),
          })}
        />

        <button type="submit" disabled={isSubmitting} className="auth-submit">
          <span>
            {isSubmitting
              ? isHindi
                ? 'खाता बन रहा है...'
                : 'Creating account...'
              : isHindi
              ? 'खाता बनाएं'
              : 'Create Account'}
          </span>
          {!isSubmitting && <ArrowRight className="auth-btn-icon" aria-hidden="true" />}
        </button>
      </form>

      <SocialAuthButtons
        label={isHindi ? 'या इसके साथ साइन अप करें' : 'Or sign up with'}
        disabled={isSubmitting || !interactive}
      />

      <p className="auth-alt">
        {isHindi ? 'पहले से पंजीकृत हैं? ' : 'Already registered? '}
        <Link to="/login" state={location.state} className="auth-alt-link" tabIndex={interactive ? undefined : -1}>
          {isHindi ? 'लॉगिन करें' : 'Sign in instead'}
        </Link>
      </p>
    </div>
  );
}
