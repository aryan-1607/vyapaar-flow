import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useAuth } from '../../auth/AuthContext';
import { getOnboardingRedirect } from '../../auth/guards';
import { FormField } from '../../components/FormField';
import { SocialAuthButtons } from '../../components/SocialAuthButtons';
import { getErrorMessage } from '../../utils/errors';

export function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const oauthError = searchParams.get('oauthError');
  const [serverError, setServerError] = useState(oauthError || '');

  useEffect(() => {
    document.title = 'Login — VyaparFlow';
  }, []);

  useEffect(() => {
    if (oauthError) setServerError(oauthError);
  }, [oauthError]);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    defaultValues: { email: '', password: '' },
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

  return (
    <div>
      <h2 className="mb-1 text-lg font-semibold text-slate-900">Sign in to your account</h2>
      <p className="mb-5 text-sm text-slate-500">Enter your email and password below.</p>

      {serverError && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {serverError}
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <FormField
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@company.com"
          error={errors.email?.message}
          {...register('email', { required: 'Required' })}
        />

        <FormField
          label="Password"
          type="password"
          autoComplete="current-password"
          placeholder="••••••••"
          error={errors.password?.message}
          {...register('password', { required: 'Required' })}
        />

        <div className="flex justify-end">
          <Link to="/forgot-password" className="text-xs font-medium text-indigo-600 hover:text-indigo-500">
            Forgot password?
          </Link>
        </div>

        <button type="submit" disabled={isSubmitting} className="btn-primary w-full">
          {isSubmitting ? 'Logging in...' : 'Login'}
        </button>
      </form>

      <SocialAuthButtons mode="login" redirectTo={target} />

      <p className="mt-5 text-center text-sm text-slate-600">
        Don&apos;t have an account?{' '}
        <Link to="/signup" className="font-medium text-indigo-600 hover:text-indigo-500">
          Create an account
        </Link>
      </p>
    </div>
  );
}
