import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useQuery } from '@tanstack/react-query';
import { UserPlus } from 'lucide-react';
import toast from 'react-hot-toast';
import { usersApi } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { FormField } from '../../components/FormField';
import { Spinner } from '../../components/Spinner';
import { StatusBadge } from '../../components/StatusBadge';
import { getErrorMessage } from '../../utils/errors';

export function AcceptInvite() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const { loginWithToken } = useAuth();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState('');

  useEffect(() => {
    document.title = 'Accept Invitation — VyaparFlow';
  }, []);

  const { data: invite, isLoading, error } = useQuery({
    queryKey: ['invite-verify', token],
    queryFn: () => usersApi.verifyInvite(token),
    enabled: Boolean(token),
    retry: false,
  });

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({ defaultValues: { name: '', password: '', confirmPassword: '' } });

  useEffect(() => {
    if (invite?.name) {
      reset({ name: invite.name, password: '', confirmPassword: '' });
    }
  }, [invite, reset]);

  const pwd = watch('password');

  if (!token || error) {
    return (
      <div className="text-center">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Invitation unavailable</h2>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          {error ? getErrorMessage(error) : 'This invitation link is missing a token.'}
        </p>
        <Link to="/login" className="btn-primary mt-5 w-full">
          Go to login
        </Link>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex justify-center py-8">
        <Spinner size="md" />
      </div>
    );
  }

  const onSubmit = async (values) => {
    setServerError('');
    try {
      const res = await usersApi.acceptInvite({
        token,
        name: values.name.trim(),
        password: values.password,
      });
      await loginWithToken(res.token);
      toast.success(`Welcome to ${invite.tenantName}!`);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setServerError(getErrorMessage(err));
    }
  };

  return (
    <div>
      <div className="mb-4 flex items-center gap-2">
        <UserPlus className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Join {invite.tenantName}</h2>
      </div>
      <div className="mb-5 flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 px-3.5 py-2.5 text-sm text-slate-600 dark:text-slate-400">
        <span>Invited as</span>
        <StatusBadge value={invite.role} />
        <span className="text-xs text-slate-500 dark:text-slate-400">({invite.email})</span>
      </div>

      {serverError && (
        <div className="mb-4 rounded-lg border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/15 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300">
          {serverError}
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <FormField
          label="Full name"
          type="text"
          placeholder="Your full name"
          error={errors.name?.message}
          {...register('name', {
            required: 'Required',
            minLength: { value: 2, message: 'At least 2 characters' },
          })}
        />

        <FormField
          label="Create password"
          type="password"
          autoComplete="new-password"
          hint="At least 8 characters"
          error={errors.password?.message}
          {...register('password', {
            required: 'Required',
            minLength: { value: 8, message: 'At least 8 characters' },
            maxLength: { value: 72, message: 'Max 72 characters' },
          })}
        />

        <FormField
          label="Confirm password"
          type="password"
          autoComplete="new-password"
          error={errors.confirmPassword?.message}
          {...register('confirmPassword', {
            required: 'Required',
            validate: (v) => v === pwd || 'Passwords do not match',
          })}
        />

        <button type="submit" disabled={isSubmitting} className="btn-primary w-full">
          {isSubmitting ? 'Joining...' : 'Accept invite & join'}
        </button>
      </form>
    </div>
  );
}
