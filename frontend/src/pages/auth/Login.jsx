import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, FlaskConical, Mail } from 'lucide-react';
import { authApi } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { useI18n } from '../../i18n/I18nContext';
import { getOnboardingRedirect } from '../../auth/guards';
import { SocialAuthButtons } from '../../components/SocialAuthButtons';
import { getErrorMessage } from '../../utils/errors';
import { AuthField, PasswordField } from './AuthField';

export function LoginForm({ interactive = true }) {
  const { login } = useAuth();
  const { isHindi } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const oauthError = searchParams.get('oauthError');
  const [serverError, setServerError] = useState(oauthError || '');

  useEffect(() => {
    if (oauthError) setServerError(oauthError);
  }, [oauthError]);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({
    defaultValues: { email: '', password: '' },
  });

  // Only fetched/rendered when TEST=true in backend/.env (returns 404 when TEST=false)
  const { data: testDir } = useQuery({
    queryKey: ['test-accounts'],
    queryFn: authApi.testAccounts,
    retry: false,
    staleTime: 5 * 60 * 1000,
  });

  const from = location.state?.from;
  const target = from?.pathname ? `${from.pathname}${from.search || ''}` : '/dashboard';

  const onSubmit = async (values) => {
    setServerError('');
    try {
      const me = await login(values);
      navigate(getOnboardingRedirect(me) || target, { replace: true });
    } catch (err) {
      setServerError(getErrorMessage(err));
    }
  };

  const fillTestAccount = (email, password) => {
    setValue('email', email, { shouldValidate: true });
    setValue('password', password, { shouldValidate: true });
    setServerError('');
  };

  return (
    <div className="auth-form-pane">
      <h1 className="auth-form-heading">{isHindi ? 'लॉगिन करें' : 'Sign In'}</h1>
      <p className="auth-form-sub">
        {isHindi ? 'जारी रखने के लिए अपने खाते की जानकारी दर्ज करें।' : 'Enter your account details to continue.'}
      </p>

      {serverError && (
        <div className="auth-alert" role="alert">
          {serverError}
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="auth-form">
        <AuthField
          label={isHindi ? 'यूज़रनेम या ईमेल' : 'Username or Email'}
          type="email"
          autoComplete="email"
          placeholder="you@company.com"
          icon={Mail}
          error={errors.email?.message}
          {...register('email', { required: isHindi ? 'आवश्यक है' : 'Required' })}
        />

        <PasswordField
          label={isHindi ? 'पासवर्ड' : 'Password'}
          autoComplete="current-password"
          placeholder={isHindi ? 'अपना पासवर्ड दर्ज करें' : 'Enter your password'}
          error={errors.password?.message}
          labelRight={
            <Link to="/forgot-password" className="auth-inline-link" tabIndex={interactive ? undefined : -1}>
              {isHindi ? 'पासवर्ड भूल गए?' : 'Forgot password?'}
            </Link>
          }
          {...register('password', { required: isHindi ? 'आवश्यक है' : 'Required' })}
        />

        <button type="submit" disabled={isSubmitting} className="auth-submit">
          <span>
            {isSubmitting
              ? isHindi
                ? 'लॉगिन हो रहा है...'
                : 'Signing in...'
              : isHindi
              ? 'लॉगिन करें'
              : 'Sign In'}
          </span>
          {!isSubmitting && <ArrowRight className="auth-btn-icon" aria-hidden="true" />}
        </button>
      </form>

      <SocialAuthButtons
        label={isHindi ? 'या इसके साथ जारी रखें' : 'Or continue with'}
        redirectTo={target}
        disabled={isSubmitting || !interactive}
      />

      <p className="auth-alt">
        {isHindi ? 'खाता नहीं है? ' : 'Need an account? '}
        <Link to="/signup" state={location.state} className="auth-alt-link" tabIndex={interactive ? undefined : -1}>
          {isHindi ? 'नया खाता बनाएं' : 'Create one'}
        </Link>
      </p>

      {testDir?.companies?.length > 0 && (
        <div className="auth-test-panel">
          <div className="auth-test-head">
            <span className="auth-test-title">
              <FlaskConical className="h-3 w-3" aria-hidden="true" />
              Test accounts
            </span>
            <code className="auth-test-pw">pw: {testDir.password}</code>
          </div>
          <div className="auth-test-list">
            {testDir.companies.map((c) => (
              <div key={c.slug} className="auth-test-company">
                <div className="auth-test-company-head">
                  <span className="auth-test-company-name">{c.name}</span>
                  <span className="auth-test-company-meta">
                    {c.currency} · {c.timezone}
                  </span>
                </div>
                <div className="auth-test-pills">
                  {c.users.map((u) => (
                    <button
                      key={u.email}
                      type="button"
                      title={`${u.email} (${u.role})`}
                      onClick={() => fillTestAccount(u.email, testDir.password)}
                      className="auth-test-pill"
                    >
                      <span className="auth-test-role">{u.role}</span>
                      <span>{u.email.split('@')[0]}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
