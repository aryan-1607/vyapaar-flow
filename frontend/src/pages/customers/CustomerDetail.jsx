import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Edit3, Plus } from 'lucide-react';
import { customersApi, ordersApi } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { can } from '../../utils/permissions';
import { formatDate, formatDateTime, formatMoney } from '../../utils/format';
import { getErrorMessage } from '../../utils/errors';
import { PageHeader } from '../../components/PageHeader';
import { Spinner } from '../../components/Spinner';
import { DataTable } from '../../components/DataTable';
import { StatusBadge } from '../../components/StatusBadge';
import { CustomerFormModal } from './CustomerFormModal';

export function CustomerDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [editOpen, setEditOpen] = useState(false);
  const [ordersPage, setOrdersPage] = useState(1);

  const canWrite = can(user?.role, 'customer:write');
  const canOrder = can(user?.role, 'order:create');

  const {
    data: customer,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['customer', id],
    queryFn: () => customersApi.get(id),
  });

  useEffect(() => {
    document.title = customer ? `${customer.name} — VyaparFlow` : 'Customer — VyaparFlow';
  }, [customer]);

  const {
    data: ordersData,
    isLoading: loadingOrders,
    error: ordersError,
  } = useQuery({
    queryKey: ['orders', { customerId: id, page: ordersPage, limit: 10 }],
    queryFn: () => ordersApi.list({ customerId: id, page: ordersPage, limit: 10 }),
    enabled: Boolean(customer),
    placeholderData: keepPreviousData,
  });

  if (isLoading) {
    return (
      <div className="flex justify-center py-16">
        <Spinner size="lg" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="card border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/15 p-6 text-sm text-red-700 dark:text-red-300">
        {getErrorMessage(error)}
      </div>
    );
  }

  const orderColumns = [
    {
      key: 'order_no',
      header: 'Order no.',
      render: (r) => (
        <Link to={`/orders/${r.id}`} className="font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-500">
          {r.order_no}
        </Link>
      ),
    },
    {
      key: 'created_at',
      header: 'Date',
      render: (r) => formatDateTime(r.created_at),
    },
    {
      key: 'total',
      header: 'Total',
      render: (r) => <span className="font-medium text-slate-900 dark:text-slate-100">{formatMoney(r.total)}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge value={r.status} />,
    },
  ];

  return (
    <div>
      <PageHeader
        title={customer.name}
        subtitle={customer.email || customer.phone || 'Customer profile'}
        actions={
          <>
            {canWrite && (
              <button type="button" onClick={() => setEditOpen(true)} className="btn-secondary">
                <Edit3 className="h-4 w-4" />
                Edit
              </button>
            )}
            {canOrder && (
              <Link to={`/orders/new?customerId=${id}`} className="btn-primary">
                <Plus className="h-4 w-4" />
                New order
              </Link>
            )}
          </>
        }
      />

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="card p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Total orders</p>
          <p className="mt-2 text-3xl font-bold text-slate-900 dark:text-slate-100">{customer.order_count ?? 0}</p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Total spend</p>
          <p className="mt-2 text-3xl font-bold text-slate-900 dark:text-slate-100">{formatMoney(customer.total_spend)}</p>
          <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">Excludes cancelled and returned orders</p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Last order</p>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">{formatDate(customer.last_order_at)}</p>
        </div>
      </div>

      <div className="card mb-6 p-5">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Profile details</h2>
        <div className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
          <div>
            <p className="text-xs text-slate-400 dark:text-slate-500">Email</p>
            <p className="mt-0.5 text-slate-800 dark:text-slate-200">{customer.email || '-'}</p>
          </div>
          <div>
            <p className="text-xs text-slate-400 dark:text-slate-500">Phone</p>
            <p className="mt-0.5 text-slate-800 dark:text-slate-200">{customer.phone || '-'}</p>
          </div>
          <div>
            <p className="text-xs text-slate-400 dark:text-slate-500">Tax / GST ID</p>
            <p className="mt-0.5 text-slate-800 dark:text-slate-200">{customer.tax_id || '-'}</p>
          </div>
          <div>
            <p className="text-xs text-slate-400 dark:text-slate-500">Billing address</p>
            <p className="mt-0.5 whitespace-pre-line text-slate-800 dark:text-slate-200">{customer.billing_address || '-'}</p>
          </div>
          <div>
            <p className="text-xs text-slate-400 dark:text-slate-500">Shipping address</p>
            <p className="mt-0.5 whitespace-pre-line text-slate-800 dark:text-slate-200">{customer.shipping_address || '-'}</p>
          </div>
          <div>
            <p className="text-xs text-slate-400 dark:text-slate-500">Notes</p>
            <p className="mt-0.5 whitespace-pre-line text-slate-800 dark:text-slate-200">{customer.notes || '-'}</p>
          </div>
        </div>
      </div>

      <h2 className="mb-3 text-base font-semibold text-slate-900 dark:text-slate-100">Order history</h2>
      <DataTable
        columns={orderColumns}
        rows={ordersData?.items || []}
        loading={loadingOrders}
        error={ordersError}
        emptyMessage="This customer has no orders yet."
        onRowClick={(row) => navigate(`/orders/${row.id}`)}
        pagination={
          ordersData
            ? {
                page: ordersData.page,
                limit: ordersData.limit,
                total: ordersData.total,
                onPageChange: setOrdersPage,
              }
            : null
        }
      />

      <CustomerFormModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        customer={customer}
      />
    </div>
  );
}
