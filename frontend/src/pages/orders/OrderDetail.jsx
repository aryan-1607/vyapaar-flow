import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileDown } from 'lucide-react';
import toast from 'react-hot-toast';
import { ordersApi } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { can } from '../../utils/permissions';
import { formatDateTime, formatMoney, toNumber } from '../../utils/format';
import { getErrorMessage } from '../../utils/errors';
import { PageHeader } from '../../components/PageHeader';
import { StatusBadge } from '../../components/StatusBadge';
import { Spinner } from '../../components/Spinner';
import { ConfirmDialog } from '../../components/ConfirmDialog';

const NEXT_ACTIONS = {
  CONFIRMED: [
    { status: 'PROCESSING', label: 'Mark Processing', danger: false },
    { status: 'CANCELLED', label: 'Cancel order', danger: true },
  ],
  PROCESSING: [
    { status: 'SHIPPED', label: 'Mark Shipped', danger: false },
    { status: 'CANCELLED', label: 'Cancel order', danger: true },
  ],
  SHIPPED: [
    { status: 'DELIVERED', label: 'Mark Delivered', danger: false },
    { status: 'CANCELLED', label: 'Cancel order', danger: true },
  ],
  DELIVERED: [{ status: 'RETURNED', label: 'Mark Returned', danger: true }],
  CANCELLED: [],
  RETURNED: [],
};

export function OrderDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [confirmAction, setConfirmAction] = useState(null);

  const canChangeStatus = can(user?.role, 'order:status');

  const {
    data: order,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ['order', id],
    queryFn: () => ordersApi.get(id),
  });

  useEffect(() => {
    document.title = order ? `${order.order_no} — VyaparFlow` : 'Order — VyaparFlow';
  }, [order]);

  const statusMutation = useMutation({
    mutationFn: (nextStatus) => ordersApi.setStatus(id, nextStatus),
    onSuccess: () => {
      toast.success('Order status updated');
      setConfirmAction(null);
      queryClient.invalidateQueries({ queryKey: ['order', id] });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['product'] });
      queryClient.invalidateQueries({ queryKey: ['movements'] });
      queryClient.invalidateQueries({ queryKey: ['low-stock'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-summary'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['customer'] });
      queryClient.invalidateQueries({ queryKey: ['ai-reorder'] });
    },
    onError: (err) => {
      toast.error(getErrorMessage(err));
      setConfirmAction(null);
      if (err?.code === 'INVALID_TRANSITION') {
        refetch();
      }
    },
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

  const actions = canChangeStatus ? NEXT_ACTIONS[order.status] || [] : [];
  const createdBy = order.history?.[0]?.user_name;

  return (
    <div>
      <PageHeader
        title={
          <span className="inline-flex flex-wrap items-center gap-3">
            <span>{order.order_no}</span>
            <StatusBadge value={order.status} />
          </span>
        }
        subtitle={`${formatDateTime(order.created_at)}${createdBy ? ` · Created by ${createdBy}` : ''}`}
        actions={
          <>
            <Link to={`/orders/${id}/invoice`} className="btn-secondary">
              <FileDown className="h-4 w-4" />
              View / Print invoice
            </Link>
            {actions.map((act) => (
              <button
                key={act.status}
                type="button"
                disabled={statusMutation.isPending}
                onClick={() => {
                  if (act.danger) {
                    setConfirmAction(act);
                  } else {
                    statusMutation.mutate(act.status);
                  }
                }}
                className={act.danger ? 'btn-danger' : 'btn-primary'}
              >
                {act.label}
              </button>
            ))}
          </>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Items Table */}
          <div className="card overflow-hidden">
            <div className="border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Items</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-left text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3">SKU</th>
                    <th className="px-4 py-3">Product</th>
                    <th className="px-4 py-3">Qty</th>
                    <th className="px-4 py-3">Unit price</th>
                    <th className="px-4 py-3">Tax %</th>
                    <th className="px-4 py-3 text-right">Line total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-900">
                  {(order.items || []).map((it) => (
                    <tr key={it.id}>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-500 dark:text-slate-400">{it.sku}</td>
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                        <Link to={`/products/${it.product_id}`} className="hover:text-indigo-600 dark:hover:text-indigo-400">
                          {it.product_name || it.name}
                        </Link>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-700 dark:text-slate-300">{it.qty}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-700 dark:text-slate-300">
                        {formatMoney(it.unit_price)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-700 dark:text-slate-300">
                        {toNumber(it.tax_pct)}%
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-medium text-slate-900 dark:text-slate-100">
                        {formatMoney(it.line_total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Timeline */}
          <div className="card p-5">
            <h2 className="mb-4 text-sm font-semibold text-slate-900 dark:text-slate-100">Status timeline</h2>
            <ol className="space-y-4">
              {(order.history || []).map((h, idx) => (
                <li key={`${h.to_status}-${h.created_at}-${idx}`} className="flex items-start gap-3">
                  <div className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-indigo-600" />
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="font-medium text-slate-900 dark:text-slate-100">
                      {h.from_status ? `${h.from_status} → ${h.to_status}` : `Order placed (${h.to_status})`}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {h.user_name ? `${h.user_name} · ` : ''}
                      {formatDateTime(h.created_at)}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>

        <div className="space-y-6 lg:col-span-1">
          {/* Customer Card */}
          <div className="card p-5">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Customer
            </h2>
            {order.customer_id ? (
              <Link
                to={`/customers/${order.customer_id}`}
                className="text-base font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-500"
              >
                {order.customer_name}
              </Link>
            ) : (
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">Walk-in customer</p>
            )}
          </div>

          {/* Totals Card */}
          <div className="card p-5">
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Totals
            </h2>
            <dl className="space-y-2.5 text-sm">
              <div className="flex justify-between">
                <dt className="text-slate-500 dark:text-slate-400">Subtotal</dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100">{formatMoney(order.subtotal)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500 dark:text-slate-400">Discount</dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100">- {formatMoney(order.discount)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500 dark:text-slate-400">Tax</dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100">{formatMoney(order.tax)}</dd>
              </div>
              <div className="flex items-baseline justify-between border-t border-slate-200 dark:border-slate-800 pt-3">
                <dt className="text-base font-semibold text-slate-900 dark:text-slate-100">Grand total</dt>
                <dd className="text-xl font-bold text-slate-900 dark:text-slate-100">{formatMoney(order.total)}</dd>
              </div>
            </dl>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => statusMutation.mutate(confirmAction.status)}
        title={`${confirmAction?.label || 'Confirm'}?`}
        message="Stock will be restored to inventory."
        confirmLabel={confirmAction?.label || 'Confirm'}
        danger
        loading={statusMutation.isPending}
      />
    </div>
  );
}
