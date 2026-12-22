import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useQuery } from '@tanstack/react-query';
import { FlaskConical } from 'lucide-react';
import { authApi } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { getOnboardingRedirect } from '../../auth/guards';
import { FormField } from '../../components/FormField';
import { SocialAuthButtons } from '../../components/SocialAuthButtons';
import { StatusBadge } from '../../components/StatusBadge';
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

  return (
    <div>
      <h2 className="mb-1 text-lg font-semibold text-slate-900 dark:text-slate-100">Sign in to your account</h2>
      <p className="mb-5 text-sm text-slate-500 dark:text-slate-400">Enter your email and password below.</p>

      {serverError && (
        <div className="mb-4 rounded-lg border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/15 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300">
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
          <Link to="/forgot-password" className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-500">
            Forgot password?
          </Link>
        </div>

        <button type="submit" disabled={isSubmitting} className="btn-primary w-full">
          {isSubmitting ? 'Logging in...' : 'Login'}
        </button>
      </form>

      <SocialAuthButtons mode="login" redirectTo={target} />

      {testDir?.companies?.length > 0 && (
        <div className="mt-5 rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/50 dark:bg-indigo-500/15 p-3.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-800 dark:text-indigo-300">
              <FlaskConical className="h-3.5 w-3.5" />
              Test Mode Companies (TEST=true)
            </span>
            <span className="rounded bg-white dark:bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:text-slate-400">
              pw: {testDir.password}
            </span>
          </div>
          <div className="max-h-48 space-y-2 overflow-y-auto pr-0.5">
            {testDir.companies.map((c) => (
              <div key={c.slug} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-200">{c.name}</p>
                  <span className="shrink-0 text-[10px] text-slate-400 dark:text-slate-500">
                    {c.currency} · {c.timezone}
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {c.users.map((u) => (
                    <button
                      key={u.email}
                      type="button"
                      onClick={() => {
                        setValue('email', u.email);
                        setValue('password', testDir.password);
                        setServerError('');
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-300 transition hover:border-indigo-300 dark:hover:border-indigo-500/30 hover:bg-indigo-50 dark:hover:bg-indigo-500/15 hover:text-indigo-700 dark:hover:text-indigo-300"
                    >
                      <StatusBadge value={u.role} />
                      <span className="hidden sm:inline">{u.email.split('@')[0]}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[10px] text-slate-500 dark:text-slate-400">
            Click any role pill to fill email &amp; password. Set <code>TEST=false</code> in <code>backend/.env</code> to hide and disable.
          </p>
        </div>
      )}

      <p className="mt-5 text-center text-sm text-slate-600 dark:text-slate-400">
        Don&apos;t have an account?{' '}
        <Link to="/signup" className="font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-500">
          Create an account
        </Link>
      </p>
    </div>
  );
}
