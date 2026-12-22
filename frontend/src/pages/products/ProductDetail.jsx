import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Edit3, SlidersHorizontal } from 'lucide-react';
import { inventoryApi, productsApi } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { can } from '../../utils/permissions';
import { formatDateTime, formatMoney, getStockStatus, toNumber } from '../../utils/format';
import { getErrorMessage } from '../../utils/errors';
import { PageHeader } from '../../components/PageHeader';
import { StatusBadge } from '../../components/StatusBadge';
import { Spinner } from '../../components/Spinner';
import { DataTable } from '../../components/DataTable';
import { AdjustStockModal } from '../inventory/AdjustStockModal';

export function ProductDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const [adjustOpen, setAdjustOpen] = useState(false);

  const canWrite = can(user?.role, 'product:write');
  const canAdjust = can(user?.role, 'stock:adjust');

  const {
    data: product,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['product', id],
    queryFn: () => productsApi.get(id),
  });

  useEffect(() => {
    document.title = product ? `${product.name} — VyaparFlow` : 'Product — VyaparFlow';
  }, [product]);

  const {
    data: movementsData,
    isLoading: loadingMovements,
    error: movementsError,
  } = useQuery({
    queryKey: ['movements', { productId: id, page: 1, limit: 10 }],
    queryFn: () => inventoryApi.movements({ productId: id, page: 1, limit: 10 }),
    enabled: Boolean(product),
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

  const movementColumns = [
    {
      key: 'created_at',
      header: 'When',
      render: (r) => formatDateTime(r.created_at),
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
        <span
          className={`font-semibold ${
            r.quantity > 0 ? 'text-emerald-600 dark:text-emerald-400' : r.quantity < 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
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
      key: 'note',
      header: 'Note',
      render: (r) => r.note || '-',
    },
  ];

  return (
    <div>
      <PageHeader
        title={product.name}
        subtitle={`SKU: ${product.sku}`}
        actions={
          <>
            {canAdjust && (
              <button type="button" onClick={() => setAdjustOpen(true)} className="btn-secondary">
                <SlidersHorizontal className="h-4 w-4" />
                Adjust stock
              </button>
            )}
            {canWrite && (
              <Link to={`/products/${id}/edit`} className="btn-primary">
                <Edit3 className="h-4 w-4" />
                Edit
              </Link>
            )}
          </>
        }
      />

      <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="card p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Stock</p>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <p className="text-3xl font-bold text-slate-900 dark:text-slate-100">
              {product.on_hand}{' '}
              <span className="text-base font-medium text-slate-500 dark:text-slate-400">{product.unit}</span>
            </p>
            <StatusBadge value={getStockStatus(product.on_hand, product.reorder_level)} />
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Reorder at {product.reorder_level}</p>
        </div>

        <div className="card p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Pricing</p>
          <dl className="mt-2 space-y-1.5 text-sm">
            <div className="flex justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Cost</dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100">{formatMoney(product.cost_price)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Selling</dt>
              <dd className="font-semibold text-slate-900 dark:text-slate-100">{formatMoney(product.sell_price)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Tax %</dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100">{toNumber(product.tax_pct)}%</dd>
            </div>
            <div className="flex justify-between pt-1">
              <dt className="text-slate-500 dark:text-slate-400">Status</dt>
              <dd>
                <StatusBadge value={product.status} />
              </dd>
            </div>
          </dl>
        </div>

        <div className="card p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Description</p>
          <p className="mt-2 whitespace-pre-line text-sm text-slate-700 dark:text-slate-300">
            {product.description || 'No description provided'}
          </p>
        </div>
      </div>

      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Recent stock movements</h2>
        <Link to="/inventory/movements" className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-500">
          Full ledger →
        </Link>
      </div>

      <DataTable
        columns={movementColumns}
        rows={movementsData?.items || []}
        loading={loadingMovements}
        error={movementsError}
        emptyMessage="No stock movements yet"
      />

      <AdjustStockModal open={adjustOpen} onClose={() => setAdjustOpen(false)} product={product} />
    </div>
  );
}
