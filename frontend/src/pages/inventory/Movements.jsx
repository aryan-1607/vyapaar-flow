import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { inventoryApi } from '../../api/endpoints';
import { formatDateTime } from '../../utils/format';
import { PageHeader } from '../../components/PageHeader';
import { DataTable } from '../../components/DataTable';
import { StatusBadge } from '../../components/StatusBadge';

const MOVEMENT_TYPES = [
  'PURCHASE_IN',
  'SALE_OUT',
  'ADJUSTMENT',
  'RETURN_IN',
  'RETURN_OUT',
  'DAMAGE',
];

export function Movements() {
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    document.title = 'Stock Movements — VyaparFlow';
  }, []);

  const params = { type: type || undefined, page, limit: 20 };

  const { data, isLoading, error } = useQuery({
    queryKey: ['movements', params],
    queryFn: () => inventoryApi.movements(params),
    placeholderData: keepPreviousData,
  });

  const columns = [
    {
      key: 'created_at',
      header: 'When',
      render: (r) => formatDateTime(r.created_at),
    },
    {
      key: 'product',
      header: 'Product',
      render: (r) => (
        <Link to={`/products/${r.product_id}`} className="font-medium text-indigo-600 hover:text-indigo-500">
          {r.product_name} <span className="font-normal text-slate-400">({r.sku})</span>
        </Link>
      ),
    },
    {
      key: 'type',
      header: 'Type',
      render: (r) => <StatusBadge value={r.type} />,
    },
    {
      key: 'quantity',
      header: 'Qty',
      render: (r) => (
        <span className={`font-semibold ${r.quantity > 0 ? 'text-emerald-600' : 'text-red-600'}`}>
          {r.quantity > 0 ? `+${r.quantity}` : r.quantity}
        </span>
      ),
    },
    {
      key: 'before_after',
      header: 'Before → After',
      render: (r) => `${r.before_qty} → ${r.after_qty}`,
    },
    {
      key: 'ref',
      header: 'Reference',
      render: (r) =>
        r.ref_type === 'order' && r.ref_id ? (
          <Link to={`/orders/${r.ref_id}`} className="font-medium text-indigo-600 hover:text-indigo-500">
            {r.note || 'View order'}
          </Link>
        ) : (
          r.note || '-'
        ),
    },
    {
      key: 'user_name',
      header: 'By',
      render: (r) => r.user_name || '-',
    },
  ];

  return (
    <div>
      <PageHeader
        title="Stock Movements"
        subtitle="Immutable ledger of every stock change"
        actions={
          <Link to="/inventory" className="btn-secondary">
            ← Back to Inventory
          </Link>
        }
      />

      <div className="card mb-4 flex items-center gap-3 p-3.5">
        <select
          value={type}
          onChange={(e) => {
            setType(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by movement type"
          className="input w-auto min-w-[200px]"
        >
          <option value="">All types</option>
          {MOVEMENT_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>

      <DataTable
        columns={columns}
        rows={data?.items || []}
        loading={isLoading}
        error={error}
        emptyMessage="No stock movements found."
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
