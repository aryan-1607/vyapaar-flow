import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { ordersApi } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { can } from '../../utils/permissions';
import { formatDateTime, formatMoney } from '../../utils/format';
import { useDebounce } from '../../hooks/useDebounce';
import { PageHeader } from '../../components/PageHeader';
import { DataTable } from '../../components/DataTable';
import { StatusBadge } from '../../components/StatusBadge';

const ORDER_STATUSES = ['CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED'];

export function OrdersList() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const canCreate = can(user?.role, 'order:create');

  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);

  const debouncedSearch = useDebounce(search, 300);

  useEffect(() => {
    document.title = 'Orders — VyaparFlow';
  }, []);

  const hasFilters = Boolean(status || debouncedSearch || from || to);
  const invalidDateRange = Boolean(from && to && from > to);

  const params = {
    status: status || undefined,
    search: debouncedSearch || undefined,
    from: from ? new Date(`${from}T00:00:00`).toISOString() : undefined,
    // End of day so orders placed on the "to" date are included
    to: to ? new Date(`${to}T23:59:59.999`).toISOString() : undefined,
    page,
    limit: 20,
  };

  const { data, isLoading, error } = useQuery({
    queryKey: ['orders', params],
    queryFn: () => ordersApi.list(params),
    placeholderData: keepPreviousData,
    enabled: !invalidDateRange,
  });

  const columns = [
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
      key: 'customer_name',
      header: 'Customer',
      render: (r) => r.customer_name || <span className="text-slate-400 dark:text-slate-500">Walk-in</span>,
    },
    {
      key: 'created_at',
      header: 'Date',
      render: (r) => formatDateTime(r.created_at),
    },
    {
      key: 'total',
      header: 'Total',
      render: (r) => <span className="font-semibold text-slate-900 dark:text-slate-100">{formatMoney(r.total)}</span>,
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
        title="Orders"
        subtitle="Customer orders and fulfillment status"
        actions={
          canCreate && (
            <Link to="/orders/new" className="btn-primary">
              <Plus className="h-4 w-4" />
              New order
            </Link>
          )
        }
      />

      <div className="card mb-4 flex flex-wrap items-end gap-3 p-3.5">
        <div className="relative min-w-[200px] flex-1">
          <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">Search</label>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by order no., customer, date, total, or status..."
              className="input pl-9"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">Status</label>
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="input w-auto min-w-[150px]"
          >
            <option value="">All statuses</option>
            {ORDER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">From</label>
          <input
            type="date"
            value={from}
            max={to || undefined}
            onChange={(e) => {
              setFrom(e.target.value);
              setPage(1);
            }}
            className={`input w-auto ${invalidDateRange ? 'input-error' : ''}`}
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">To</label>
          <input
            type="date"
            value={to}
            min={from || undefined}
            onChange={(e) => {
              setTo(e.target.value);
              setPage(1);
            }}
            className={`input w-auto ${invalidDateRange ? 'input-error' : ''}`}
          />
        </div>

        {(from || to) && (
          <button
            type="button"
            onClick={() => {
              setFrom('');
              setTo('');
              setPage(1);
            }}
            className="btn-secondary py-2 text-xs"
          >
            Clear dates
          </button>
        )}

        {invalidDateRange && (
          <p className="w-full text-xs font-medium text-red-600 dark:text-red-400">
            &ldquo;From&rdquo; date cannot be after &ldquo;To&rdquo; date. Please select a valid date range.
          </p>
        )}
      </div>

      <DataTable
        columns={columns}
        rows={invalidDateRange ? [] : data?.items || []}
        loading={!invalidDateRange && isLoading}
        error={invalidDateRange ? null : error}
        emptyMessage={
          invalidDateRange
            ? 'Fix the date range above to view orders.'
            : hasFilters
              ? 'No matching orders found.'
              : 'No orders yet. Create your first order.'
        }
        emptyAction={
          !invalidDateRange && !hasFilters && canCreate ? (
            <Link to="/orders/new" className="btn-primary">
              <Plus className="h-4 w-4" />
              New order
            </Link>
          ) : null
        }
        onRowClick={(row) => navigate(`/orders/${row.id}`)}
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
    </div>
  );
}
