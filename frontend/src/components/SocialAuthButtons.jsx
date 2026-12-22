import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import toast from 'react-hot-toast';
import { authApi } from '../api/endpoints';
import { useAuth } from '../auth/AuthContext';
import { getOnboardingRedirect } from '../auth/guards';
import { getErrorMessage } from '../utils/errors';
import { Modal } from './Modal';
import { FormField } from './FormField';

function GoogleIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

export function SocialAuthButtons({ redirectTo = '/dashboard', companyName = '' }) {
  const { devOAuthLogin } = useAuth();
  const navigate = useNavigate();
  const [devModalOpen, setDevModalOpen] = useState(false);

  const { data: providers } = useQuery({
    queryKey: ['oauth-providers'],
    queryFn: authApi.oauthProviders,
    staleTime: 5 * 60 * 1000,
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    defaultValues: { email: '', name: '', companyName: '' },
  });

  const startGoogleOAuth = () => {
    const info = providers?.google;
    const apiBase = import.meta.env.VITE_API_URL || '/api/v1';

    if (info?.configured) {
      const qs = companyName ? `?companyName=${encodeURIComponent(companyName)}` : '';
      // Full-page redirect ensures Google returns cleanly to the main site window (never trapped in a dialog box)
      window.location.href = `${apiBase}/auth/oauth/google${qs}`;
      return;
    }

    if (info?.devDemo) {
      reset({
        email: 'demo.google@vyaparflow.dev',
        name: 'Google Demo User',
        companyName: companyName || '',
      });
      setDevModalOpen(true);
      return;
    }

    toast.error('Google OAuth is not configured on the server.');
  };

  const onDevSubmit = async (values) => {
    try {
      const me = await devOAuthLogin({
        provider: 'google',
        email: values.email.trim(),
        name: values.name.trim(),
        companyName: values.companyName?.trim() || undefined,
      });
      toast.success('Signed in with Google');
      setDevModalOpen(false);
      navigate(getOnboardingRedirect(me) || redirectTo, { replace: true });
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  return (
    <div className="mt-5">
      <div className="relative my-5">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-slate-200 dark:border-slate-800" />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-white dark:bg-slate-900 px-2 text-slate-400 dark:text-slate-500">or</span>
        </div>
      </div>

      <button
        type="button"
        onClick={startGoogleOAuth}
        className="btn-secondary w-full justify-center py-2.5"
      >
        <GoogleIcon />
        <span>Continue with Google</span>
      </button>

      <Modal
        open={devModalOpen}
        onClose={isSubmitting ? undefined : () => setDevModalOpen(false)}
        title="Dev OAuth Sandbox — Google"
        width="sm"
      >
        <p className="mb-4 rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/15 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
          To show the real Google account chooser, add <code>GOOGLE_CLIENT_ID</code> and{' '}
          <code>GOOGLE_CLIENT_SECRET</code> to <code>backend/.env</code>. Running local development sandbox for now.
        </p>

        <form onSubmit={handleSubmit(onDevSubmit)} className="space-y-4">
          <FormField
            label="Email"
            type="email"
            error={errors.email?.message}
            {...register('email', { required: 'Required' })}
          />

          <FormField
            label="Full name"
            type="text"
            error={errors.name?.message}
            {...register('name', {
              required: 'Required',
              minLength: { value: 2, message: 'At least 2 characters' },
            })}
          />

          <FormField
            label="Company name (optional for new accounts)"
            type="text"
            placeholder="e.g. Demo Enterprises"
            error={errors.companyName?.message}
            {...register('companyName')}
          />

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              className="btn-secondary"
              disabled={isSubmitting}
              onClick={() => setDevModalOpen(false)}
            >
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={isSubmitting}>
              {isSubmitting ? 'Signing in...' : 'Continue'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
