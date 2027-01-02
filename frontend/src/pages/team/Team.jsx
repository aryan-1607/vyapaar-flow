import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, MailPlus, RefreshCw, Search, Trash2, UserPlus } from 'lucide-react';
import toast from 'react-hot-toast';
import { usersApi } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { useI18n } from '../../i18n/I18nContext';
import { formatDate, formatDateTime } from '../../utils/format';
import { getErrorMessage } from '../../utils/errors';
import { PageHeader } from '../../components/PageHeader';
import { DataTable } from '../../components/DataTable';
import { StatusBadge } from '../../components/StatusBadge';
import { Modal } from '../../components/Modal';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { FormField } from '../../components/FormField';

const ROLE_DESCRIPTIONS = {
  owner: 'Owner: full workspace control including admins and billing',
  admin: 'Admin: manage team members, settings, products, orders, and AI',
  manager: 'Manager: manage products, orders, stock adjustments, customers, and AI',
  staff: 'Staff: create orders, manage customers, view stock',
  viewer: 'Viewer: read-only access across workspace',
};

export function Team() {
  const { user } = useAuth();
  const { isHindi } = useI18n();
  const queryClient = useQueryClient();
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [lastInviteLink, setLastInviteLink] = useState('');
  const [confirmRemove, setConfirmRemove] = useState(null);
  const [search, setSearch] = useState('');

  const isOwner = user?.role === 'owner';

  useEffect(() => {
    document.title = 'Team — VyaparFlow';
  }, []);

  const { data: users, isLoading, error } = useQuery({
    queryKey: ['users'],
    queryFn: usersApi.list,
  });

  const { data: invites } = useQuery({
    queryKey: ['user-invites'],
    queryFn: usersApi.listInvites,
  });

  const inviteForm = useForm({
    defaultValues: { email: '', name: '', role: 'staff' },
  });

  const createForm = useForm({
    defaultValues: { name: '', email: '', password: '', role: 'staff' },
  });

  const inviteMutation = useMutation({
    mutationFn: (payload) => usersApi.createInvite(payload),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['user-invites'] });
      if (res.inviteUrl) {
        setLastInviteLink(res.inviteUrl);
        toast.success(
          res.emailSent
            ? 'Invitation sent!'
            : 'Invite link created (copy & share it — SMTP is not configured).'
        );
      } else {
        toast.success('Invitation email sent!');
        setInviteModalOpen(false);
      }
      inviteForm.reset({ email: '', name: '', role: 'staff' });
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const resendInviteMutation = useMutation({
    mutationFn: (inviteId) => usersApi.resendInvite(inviteId),
    onSuccess: (res) => {
      if (res.inviteUrl) {
        navigator.clipboard?.writeText(res.inviteUrl).catch(() => {});
        toast.success('Invite refreshed and link copied to clipboard');
      } else {
        toast.success('Invitation email resent');
      }
      queryClient.invalidateQueries({ queryKey: ['user-invites'] });
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const revokeInviteMutation = useMutation({
    mutationFn: (inviteId) => usersApi.revokeInvite(inviteId),
    onSuccess: () => {
      toast.success('Invitation revoked');
      queryClient.invalidateQueries({ queryKey: ['user-invites'] });
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const createMutation = useMutation({
    mutationFn: (payload) => usersApi.create(payload),
    onSuccess: () => {
      toast.success('Team member added (temporary password prompt enabled)');
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setCreateModalOpen(false);
      createForm.reset({ name: '', email: '', password: '', role: 'staff' });
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const roleMutation = useMutation({
    mutationFn: ({ id, role }) => usersApi.updateRole(id, role),
    onSuccess: () => {
      toast.success('Role updated. User session will refresh.');
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, isActive }) => usersApi.updateStatus(id, isActive),
    onSuccess: (_res, vars) => {
      toast.success(vars.isActive ? 'User activated' : 'User deactivated & signed out');
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const removeMutation = useMutation({
    mutationFn: (id) => usersApi.remove(id),
    onSuccess: () => {
      toast.success('Team member removed');
      setConfirmRemove(null);
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err) => {
      setConfirmRemove(null);
      toast.error(getErrorMessage(err));
    },
  });

  const activeOwnerCount = (users || []).filter((u) => u.role === 'owner' && u.is_active).length;

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users || [];
    return (users || []).filter((r) => {
      const statusLabel = r.is_active ? 'active' : 'inactive';
      return (
        String(r.name || '').toLowerCase().includes(q) ||
        String(r.email || '').toLowerCase().includes(q) ||
        String(r.role || '').toLowerCase().includes(q) ||
        statusLabel.includes(q) ||
        formatDate(r.created_at).toLowerCase().includes(q) ||
        (r.last_login_at ? formatDateTime(r.last_login_at).toLowerCase().includes(q) : 'never'.includes(q))
      );
    });
  }, [users, search]);

  const columns = [
    {
      key: 'name',
      header: isHindi ? 'सदस्य' : 'Member',
      render: (r) => (
        <div>
          <p className="font-medium text-slate-900 dark:text-slate-100">
            {r.name}
            {r.id === user?.id && (
              <span className="ml-1.5 text-xs text-slate-400 dark:text-slate-500">
                {isHindi ? '(आप)' : '(you)'}
              </span>
            )}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">{r.email}</p>
        </div>
      ),
    },
    {
      key: 'role',
      header: isHindi ? 'भूमिका' : 'Role',
      render: (r) => {
        const isLastOwner = r.role === 'owner' && activeOwnerCount <= 1;
        const canEditThisRole =
          !isLastOwner &&
          (isOwner || (r.role !== 'owner' && r.role !== 'admin'));
        if (!canEditThisRole) return <StatusBadge value={r.role} />;
        return (
          <select
            value={r.role}
            disabled={roleMutation.isPending}
            onChange={(e) => roleMutation.mutate({ id: r.id, role: e.target.value })}
            aria-label={`Change role for ${r.name}`}
            className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 focus:border-indigo-500 focus:outline-none"
          >
            {isOwner && <option value="owner">Owner</option>}
            {isOwner && <option value="admin">Admin</option>}
            <option value="manager">Manager</option>
            <option value="staff">Staff</option>
            <option value="viewer">Viewer</option>
          </select>
        );
      },
    },
    {
      key: 'is_active',
      header: isHindi ? 'स्थिति' : 'Status',
      render: (r) => (
        <StatusBadge
          value={r.is_active ? 'active' : 'archived'}
          label={r.is_active ? (isHindi ? 'सक्रिय' : 'Active') : (isHindi ? 'निष्क्रिय' : 'Inactive')}
        />
      ),
    },
    {
      key: 'last_login_at',
      header: isHindi ? 'अंतिम लॉगिन' : 'Last login',
      render: (r) =>
        r.last_login_at
          ? formatDateTime(r.last_login_at)
          : <span className="text-slate-400 dark:text-slate-500">{isHindi ? 'कभी नहीं' : 'Never'}</span>,
    },
    { key: 'created_at', header: isHindi ? 'जुड़ने की तारीख' : 'Joined', render: (r) => formatDate(r.created_at) },
    {
      key: 'actions',
      header: isHindi ? 'कार्य' : 'Actions',
      isAction: true,
      render: (r) => {
        const isSelf = r.id === user?.id;
        const isLastOwner = r.role === 'owner' && activeOwnerCount <= 1;
        const locked = isSelf || isLastOwner || (!isOwner && (r.role === 'owner' || r.role === 'admin'));
        if (locked) return <span className="text-xs text-slate-400 dark:text-slate-500">—</span>;
        return (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={statusMutation.isPending}
              onClick={() => statusMutation.mutate({ id: r.id, isActive: !r.is_active })}
              className="btn-secondary px-2.5 py-1 text-xs"
            >
              {r.is_active ? (isHindi ? 'निष्क्रिय करें' : 'Deactivate') : (isHindi ? 'सक्रिय करें' : 'Activate')}
            </button>
            <button
              type="button"
              onClick={() => setConfirmRemove(r)}
              aria-label={`Remove ${r.name}`}
              className="rounded-md p-1.5 text-slate-400 dark:text-slate-500 hover:bg-red-50 dark:hover:bg-red-500/15 hover:text-red-600 dark:hover:text-red-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={isHindi ? 'टीम' : 'Team'}
        subtitle={
          isHindi
            ? 'सदस्यों, भूमिकाओं, अनुमतियों और ईमेल निमंत्रणों को मैनेज करें'
            : 'Manage members, roles, permissions, and email invitations'
        }
        actions={
          <>
            <button
              type="button"
              onClick={() => {
                setLastInviteLink('');
                inviteForm.reset({ email: '', name: '', role: 'staff' });
                setInviteModalOpen(true);
              }}
              className="btn-primary"
            >
              <MailPlus className="h-4 w-4" />
              {isHindi ? 'ईमेल से आमंत्रित करें' : 'Invite by email'}
            </button>
            <button
              type="button"
              onClick={() => {
                createForm.reset({ name: '', email: '', password: '', role: 'staff' });
                setCreateModalOpen(true);
              }}
              className="btn-secondary"
            >
              <UserPlus className="h-4 w-4" />
              {isHindi ? 'सीधे जोड़ें' : 'Add directly'}
            </button>
          </>
        }
      />

      <div className="card p-3.5">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              isHindi
                ? 'नाम, ईमेल, भूमिका, स्थिति या तारीख से खोजें...'
                : 'Search by name, email, role, status, or date...'
            }
            className="input pl-9"
          />
        </div>
      </div>

      <DataTable
        columns={columns}
        rows={filteredUsers}
        loading={isLoading}
        error={error}
        emptyMessage={
          search.trim()
            ? (isHindi ? 'कोई मेल खाने वाला टीम सदस्य नहीं मिला।' : 'No matching team members found.')
            : (isHindi ? 'अभी कोई टीम सदस्य नहीं है।' : 'No team members yet.')
        }
      />

      {/* Pending Invitations */}
      {invites?.length > 0 && (
        <div className="card overflow-hidden">
          <div className="border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isHindi ? 'लंबित निमंत्रण' : 'Pending Invitations'}
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-left text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Email</th>
                  <th className="px-4 py-2.5">Role</th>
                  <th className="px-4 py-2.5">Expires</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                {invites.map((inv) => (
                  <tr key={inv.id}>
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">{inv.email}</td>
                    <td className="px-4 py-3">
                      <StatusBadge value={inv.role} />
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">{formatDate(inv.expires_at)}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => resendInviteMutation.mutate(inv.id)}
                          className="btn-secondary px-2.5 py-1 text-xs"
                        >
                          <RefreshCw className="h-3 w-3" />
                          Resend
                        </button>
                        <button
                          type="button"
                          onClick={() => revokeInviteMutation.mutate(inv.id)}
                          className="btn-secondary px-2.5 py-1 text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/15"
                        >
                          Revoke
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Role Reference */}
      <div className="card p-5">
        <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
          {isHindi ? 'भूमिका अनुमति मार्गदर्शिका' : 'Role Permissions Guide'}
        </h3>
        <div className="grid grid-cols-1 gap-2 text-xs text-slate-600 dark:text-slate-400 sm:grid-cols-2 lg:grid-cols-3">
          {Object.entries(
            isHindi
              ? {
                  owner: 'Owner: एडमिन और बिलिंग सहित पूरे कार्यक्षेत्र का नियंत्रण',
                  admin: 'Admin: टीम के सदस्यों, सेटिंग्स, सामान, ऑर्डर और AI का प्रबंधन',
                  manager: 'Manager: सामान, ऑर्डर, स्टॉक समायोजन, ग्राहक और AI का प्रबंधन',
                  staff: 'Staff: ऑर्डर बनाएं, ग्राहक मैनेज करें, स्टॉक देखें',
                  viewer: 'Viewer: पूरे कार्यक्षेत्र में केवल देखने की अनुमति',
                }
              : ROLE_DESCRIPTIONS
          ).map(([role, desc]) => (
            <div key={role} className="flex items-start gap-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 p-2.5">
              <StatusBadge value={role} />
              <span>{desc.split(': ')[1]}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Invite by email modal */}
      <Modal
        open={inviteModalOpen}
        onClose={inviteMutation.isPending ? undefined : () => setInviteModalOpen(false)}
        title="Invite team member"
        width="sm"
      >
        <p className="mb-4 text-xs text-slate-500 dark:text-slate-400">
          They will receive a secure link to create their own password and join your workspace.
        </p>

        {lastInviteLink && (
          <div className="mb-4 rounded-lg border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-500/15 p-3 text-xs">
            <p className="font-semibold text-indigo-900 dark:text-indigo-200">Shareable invite link</p>
            <div className="mt-1.5 flex items-center gap-2">
              <input type="text" readOnly value={lastInviteLink} className="input flex-1 py-1 text-xs" />
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(lastInviteLink);
                  toast.success('Copied invite link');
                }}
                className="btn-secondary px-2.5 py-1 text-xs"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        <form onSubmit={inviteForm.handleSubmit((v) => inviteMutation.mutate(v))} className="space-y-4">
          <FormField
            label="Email"
            type="email"
            placeholder="priya@company.com"
            error={inviteForm.formState.errors.email?.message}
            {...inviteForm.register('email', { required: 'Required' })}
          />
          <FormField
            label="Name (optional)"
            type="text"
            placeholder="e.g. Priya Verma"
            error={inviteForm.formState.errors.name?.message}
            {...inviteForm.register('name')}
          />
          <FormField
            label="Role"
            as="select"
            hint={ROLE_DESCRIPTIONS[inviteForm.watch('role')]}
            error={inviteForm.formState.errors.role?.message}
            {...inviteForm.register('role', { required: 'Required' })}
          >
            {isOwner && <option value="admin">Admin</option>}
            <option value="manager">Manager</option>
            <option value="staff">Staff</option>
            <option value="viewer">Viewer</option>
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              className="btn-secondary"
              disabled={inviteMutation.isPending}
              onClick={() => setInviteModalOpen(false)}
            >
              Close
            </button>
            <button type="submit" className="btn-primary" disabled={inviteMutation.isPending}>
              {inviteMutation.isPending ? 'Sending...' : 'Send invite'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Direct create modal (temporary password) */}
      <Modal
        open={createModalOpen}
        onClose={createMutation.isPending ? undefined : () => setCreateModalOpen(false)}
        title="Add team member directly"
        width="sm"
      >
        <p className="mb-4 rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/15 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
          Direct accounts are marked verified by default and prompted to change their temporary password after logging in.
        </p>
        <form
          onSubmit={createForm.handleSubmit((values) =>
            createMutation.mutate({
              name: values.name.trim(),
              email: values.email.trim(),
              password: values.password,
              role: values.role,
            })
          )}
          className="space-y-4"
        >
          <FormField
            label="Name"
            type="text"
            placeholder="e.g. Priya Verma"
            error={createForm.formState.errors.name?.message}
            {...createForm.register('name', {
              required: 'Required',
              minLength: { value: 2, message: 'At least 2 characters' },
            })}
          />
          <FormField
            label="Email"
            type="email"
            placeholder="priya@company.com"
            error={createForm.formState.errors.email?.message}
            {...createForm.register('email', { required: 'Required' })}
          />
          <FormField
            label="Temporary password"
            type="password"
            placeholder="••••••••"
            hint="At least 8 characters"
            error={createForm.formState.errors.password?.message}
            {...createForm.register('password', {
              required: 'Required',
              minLength: { value: 8, message: 'At least 8 characters' },
              maxLength: { value: 72, message: 'Max 72 characters' },
            })}
          />
          <FormField
            label="Role"
            as="select"
            hint={ROLE_DESCRIPTIONS[createForm.watch('role')]}
            error={createForm.formState.errors.role?.message}
            {...createForm.register('role', { required: 'Required' })}
          >
            {isOwner && <option value="admin">Admin</option>}
            <option value="manager">Manager</option>
            <option value="staff">Staff</option>
            <option value="viewer">Viewer</option>
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              className="btn-secondary"
              disabled={createMutation.isPending}
              onClick={() => setCreateModalOpen(false)}
            >
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Saving...' : 'Add user'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmRemove)}
        onClose={() => setConfirmRemove(null)}
        onConfirm={() => removeMutation.mutate(confirmRemove.id)}
        title={`Remove ${confirmRemove?.name}?`}
        message="This will remove the user from your workspace. If they have order or stock history, deactivate them instead."
        confirmLabel="Remove user"
        danger
        loading={removeMutation.isPending}
      />
    </div>
  );
}
