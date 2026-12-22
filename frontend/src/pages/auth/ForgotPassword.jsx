import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { authApi } from '../../api/endpoints';
import { FormField } from '../../components/FormField';
import { getErrorMessage } from '../../utils/errors';

export function ForgotPassword() {
  const [submitted, setSubmitted] = useState(false);
  const [serverError, setServerError] = useState('');

  useEffect(() => {
    document.title = 'Forgot Password — VyaparFlow';
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ defaultValues: { email: '' } });

  const onSubmit = async (values) => {
    setServerError('');
    try {
      await authApi.forgotPassword({ email: values.email.trim() });
      setSubmitted(true);
    } catch (err) {
      setServerError(getErrorMessage(err));
    }
  };

  if (submitted) {
    return (
      <div className="text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="h-6 w-6" />
        </div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Check your inbox</h2>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          We have sent a password reset link to your email address. The link expires in 30 minutes.
        </p>
        <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">
          Don&apos;t see it? Check your spam folder.
        </p>
        <Link to="/login" className="btn-primary mt-6 w-full">
          Back to login
        </Link>
      </div>
    );
  }

  return (
    <div>
      <h2 className="mb-1 text-lg font-semibold text-slate-900 dark:text-slate-100">Forgot your password?</h2>
      <p className="mb-5 text-sm text-slate-500 dark:text-slate-400">
        Enter your account email and we&apos;ll send you a one-time reset link.
      </p>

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

        <button type="submit" disabled={isSubmitting} className="btn-primary w-full">
          {isSubmitting ? 'Sending link...' : 'Send reset link'}
        </button>
      </form>

      <div className="mt-5 text-center">
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-500"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to login
        </Link>
      </div>
    </div>
  );
}
