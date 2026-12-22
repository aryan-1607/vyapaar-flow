import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { CheckCircle2, KeyRound } from 'lucide-react';
import { authApi } from '../../api/endpoints';
import { FormField } from '../../components/FormField';
import { getErrorMessage } from '../../utils/errors';

export function ResetPassword() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const [done, setDone] = useState(false);
  const [serverError, setServerError] = useState('');

  useEffect(() => {
    document.title = 'Reset Password — VyaparFlow';
  }, []);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({ defaultValues: { newPassword: '', confirmPassword: '' } });

  const newPwd = watch('newPassword');

  if (!token) {
    return (
      <div className="text-center">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Invalid reset link</h2>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          The password reset link is missing a token. Please request a new reset email.
        </p>
        <Link to="/forgot-password" className="btn-primary mt-5 w-full">
          Request new link
        </Link>
      </div>
    );
  }

  if (done) {
    return (
      <div className="text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="h-6 w-6" />
        </div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Password updated</h2>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          Your password has been changed and all previous sessions have been signed out.
        </p>
        <Link to="/login" className="btn-primary mt-6 w-full">
          Sign in with new password
        </Link>
      </div>
    );
  }

  const onSubmit = async (values) => {
    setServerError('');
    try {
      await authApi.resetPassword({ token, newPassword: values.newPassword });
      setDone(true);
    } catch (err) {
      setServerError(getErrorMessage(err));
    }
  };

  return (
    <div>
      <div className="mb-4 flex items-center gap-2">
        <KeyRound className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Set a new password</h2>
      </div>
      <p className="mb-5 text-sm text-slate-500 dark:text-slate-400">
        Choose a strong password (at least 8 characters).
      </p>

      {serverError && (
        <div className="mb-4 rounded-lg border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/15 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300">
          {serverError}
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <FormField
          label="New password"
          type="password"
          autoComplete="new-password"
          placeholder="••••••••"
          hint="Use 8+ characters with a mix of letters and numbers"
          error={errors.newPassword?.message}
          {...register('newPassword', {
            required: 'Required',
            minLength: { value: 8, message: 'At least 8 characters' },
            maxLength: { value: 72, message: 'Max 72 characters' },
          })}
        />

        <FormField
          label="Confirm new password"
          type="password"
          autoComplete="new-password"
          placeholder="••••••••"
          error={errors.confirmPassword?.message}
          {...register('confirmPassword', {
            required: 'Required',
            validate: (v) => v === newPwd || 'Passwords do not match',
          })}
        />

        <button type="submit" disabled={isSubmitting} className="btn-primary w-full">
          {isSubmitting ? 'Updating...' : 'Reset password'}
        </button>
      </form>
    </div>
  );
}
