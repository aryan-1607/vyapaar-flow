import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import toast from 'react-hot-toast';
import { customersApi } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { useI18n } from '../../i18n/I18nContext';
import { can } from '../../utils/permissions';
import { getErrorMessage } from '../../utils/errors';
import { useDebounce } from '../../hooks/useDebounce';
import { PageHeader } from '../../components/PageHeader';
import { DataTable } from '../../components/DataTable';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { CustomerFormModal } from './CustomerFormModal';

export function CustomersList() {
  const { user } = useAuth();
  const { t, isHindi } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const canWrite = can(user?.role, 'customer:write');
  const canDelete = can(user?.role, 'customer:delete');

  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const debouncedSearch = useDebounce(search, 300);

  useEffect(() => {
    document.title = 'Customers — VyaparFlow';
  }, []);

  const params = { search: debouncedSearch, page, limit: 20 };

  const { data, isLoading, error } = useQuery({
    queryKey: ['customers', params],
    queryFn: () => customersApi.list(params),
    placeholderData: keepPreviousData,
  });

  // Reset out-of-range page after deleting the last customer on a later page
  useEffect(() => {
    if (data && page > 1) {
      const totalPages = Math.max(1, Math.ceil((data.total || 0) / (data.limit || 20)));
      if (page > totalPages) setPage(totalPages);
    }
  }, [data, page]);

  const hasFilters = Boolean(debouncedSearch);

  const deleteMutation = useMutation({
    mutationFn: (id) => customersApi.remove(id),
    onSuccess: (_res, id) => {
      toast.success('Customer deleted');
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['customer', id] });
      setDeleteTarget(null);
    },
    onError: (err) => {
      if (err?.code === 'CONFLICT') {
        toast.error('This customer has existing orders and cannot be deleted');
      } else {
        toast.error(getErrorMessage(err));
      }
      setDeleteTarget(null);
    },
  });

  const columns = [
    {
      key: 'name',
      header: t('common.name'),
      render: (r) => (
        <Link to={`/customers/${r.id}`} className="font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-500">
          {r.name}
        </Link>
      ),
    },
    { key: 'email', header: t('common.email'), render: (r) => r.email || '-' },
    { key: 'phone', header: t('common.phone'), render: (r) => r.phone || '-' },
    ...(canWrite || canDelete
      ? [
          {
            key: 'actions',
            header: t('common.actions'),
            isAction: true,
            render: (r) => (
              <div className="flex items-center gap-3">
                {canWrite && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCustomer(r);
                      setModalOpen(true);
                    }}
                    className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-500"
                  >
                    {t('common.edit')}
                  </button>
                )}
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(r)}
                    className="text-xs font-medium text-red-600 dark:text-red-400 hover:text-red-500"
                  >
                    {t('common.delete')}
                  </button>
                )}
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <div>
      <PageHeader
        title={t('customers.title')}
        subtitle={t('customers.subtitle')}
        actions={
          canWrite && (
            <button
              type="button"
              onClick={() => {
                setEditingCustomer(null);
                setModalOpen(true);
              }}
              className="btn-primary"
            >
              <Plus className="h-4 w-4" />
              {t('customers.add')}
            </button>
          )
        }
      />

      <div className="card mb-4 p-3.5">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={isHindi ? 'नाम, ईमेल, फ़ोन, GST या पते से खोजें...' : 'Search by name, email, phone, tax ID, or address...'}
            className="input pl-9"
          />
        </div>
      </div>

      <DataTable
        columns={columns}
        rows={data?.items || []}
        loading={isLoading}
        error={error}
        emptyMessage={
          hasFilters
            ? isHindi
              ? 'कोई मिलता-जुलता ग्राहक नहीं मिला।'
              : 'No matching customers found.'
            : t('customers.empty')
        }
        emptyAction={
          !hasFilters && canWrite ? (
            <button
              type="button"
              onClick={() => {
                setEditingCustomer(null);
                setModalOpen(true);
              }}
              className="btn-primary"
            >
              <Plus className="h-4 w-4" />
              {t('customers.add')}
            </button>
          ) : null
        }
        onRowClick={(row) => navigate(`/customers/${row.id}`)}
        pagination={
          data
            ? {
                page: data.page,
                limit: data.limit,
                total: data.total,
                onPageChange: setPage,
              }
            : null
        }
      />

      <CustomerFormModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingCustomer(null);
        }}
        customer={editingCustomer}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteMutation.mutate(deleteTarget.id)}
        title={isHindi ? 'ग्राहक हटाएं?' : 'Delete customer?'}
        message={
          isHindi
            ? `${deleteTarget?.name || 'यह ग्राहक'} हमेशा के लिए हट जाएगा।`
            : `${deleteTarget?.name || 'This customer'} will be permanently deleted.`
        }
        confirmLabel={t('common.delete')}
        danger
        loading={deleteMutation.isPending}
      />
    </div>
  );
}
