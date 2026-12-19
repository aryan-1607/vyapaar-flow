import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, Plus, RefreshCw, SlidersHorizontal } from 'lucide-react';
import { dashboardApi } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { can } from '../../utils/permissions';
import { formatDateTime, formatMoney, formatShortMoney, toNumber } from '../../utils/format';
import { getErrorMessage } from '../../utils/errors';
import { PageHeader } from '../../components/PageHeader';
import { ORDER_STATUS_HEX, StatusBadge } from '../../components/StatusBadge';
import { AdjustStockModal } from '../inventory/AdjustStockModal';
import { CustomerFormModal } from '../customers/CustomerFormModal';

export function Dashboard() {
  const { user } = useAuth();
  const [adjustProduct, setAdjustProduct] = useState(null);
  const [customerModalOpen, setCustomerModalOpen] = useState(false);

  const canOrder = can(user?.role, 'order:create');
  const canProduct = can(user?.role, 'product:write');
  const canCustomer = can(user?.role, 'customer:write');
  const canAdjust = can(user?.role, 'stock:adjust');

  useEffect(() => {
    document.title = 'Dashboard — VyaparFlow';
  }, []);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['dashboard'],
    queryFn: dashboardApi.summary,
  });

  const kpis = data?.kpis || {};
  const currency = data?.currency || user?.organization?.currency || 'INR';
  const trendData = (data?.salesTrend || []).map((d) => ({
    day: d.day,
    label: format(new Date(`${d.day}T00:00:00`), 'dd MMM'),
    sales: toNumber(d.sales),
    orders: d.orders,
  }));
  const hasTrendSales = trendData.some((d) => d.sales > 0 || d.orders > 0);

  const topProducts = (data?.topProducts || []).map((p) => ({
    ...p,
    shortName: p.name.length > 16 ? `${p.name.slice(0, 15)}…` : p.name,
    units: Number(p.units),
    revenue: toNumber(p.revenue),
  }));

  const ordersByStatus = data?.ordersByStatus || [];
  const recentOrders = data?.recentOrders || [];
  const lowStockItems = data?.lowStockItems || [];

  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle={`Live overview for ${user?.tenantName || 'your company'}${data?.timezone ? ` · ${data.timezone} (week starts ${data.weekStartsOn || 'Monday'})` : ''}`}
        actions={
          <>
            {canOrder && (
              <Link to="/orders/new" className="btn-primary">
                <Plus className="h-4 w-4" />
                New order
              </Link>
            )}
            {canProduct && (
              <Link to="/products/new" className="btn-secondary">
                <Plus className="h-4 w-4" />
                Add product
              </Link>
            )}
            {canCustomer && (
              <button
                type="button"
                onClick={() => setCustomerModalOpen(true)}
                className="btn-secondary"
              >
                <Plus className="h-4 w-4" />
                Add customer
              </button>
            )}
          </>
        }
      />

      {error ? (
        <div className="card border-red-200 bg-red-50 p-6">
          <p className="text-sm text-red-700">{getErrorMessage(error)}</p>
          <button type="button" onClick={() => refetch()} className="btn-secondary mt-3 text-xs">
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      ) : isLoading ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="card p-5">
                <div className="h-3 w-24 animate-pulse rounded bg-slate-200" />
                <div className="mt-3 h-8 w-32 animate-pulse rounded bg-slate-200" />
              </div>
            ))}
          </div>
          <div className="card p-5">
            <div className="h-[260px] animate-pulse rounded bg-slate-100" />
          </div>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="card p-5">
              <div className="h-[260px] animate-pulse rounded bg-slate-100" />
            </div>
            <div className="card p-5">
              <div className="h-[260px] animate-pulse rounded bg-slate-100" />
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* 6 KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="card p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Sales today</p>
              <p className="mt-2 text-2xl font-bold text-slate-900">{formatMoney(kpis.sales_today, currency)}</p>
            </div>

            <div className="card p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Sales this month</p>
              <p className="mt-2 text-2xl font-bold text-slate-900">{formatMoney(kpis.sales_month, currency)}</p>
            </div>

            <div className="card p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Orders this month</p>
              <p className="mt-2 text-2xl font-bold text-slate-900">{kpis.orders_month ?? 0}</p>
            </div>

            <div className="card p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Pending orders</p>
              <p className="mt-2 text-2xl font-bold text-slate-900">{kpis.pending_orders ?? 0}</p>
              <p className="mt-1 text-xs text-slate-400">Confirmed + Processing</p>
            </div>

            <Link
              to="/inventory/low-stock"
              className={`card block p-5 transition hover:border-slate-300 ${
                (kpis.low_stock_count ?? 0) > 0 ? 'border-amber-200 bg-amber-50/40' : ''
              }`}
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Low-stock items
                </p>
                {(kpis.low_stock_count ?? 0) > 0 && (
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                )}
              </div>
              <p
                className={`mt-2 text-2xl font-bold ${
                  (kpis.low_stock_count ?? 0) > 0 ? 'text-amber-700' : 'text-slate-900'
                }`}
              >
                {kpis.low_stock_count ?? 0}
              </p>
            </Link>

            <div className="card p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Stock value</p>
              <p className="mt-2 text-2xl font-bold text-slate-900">{formatMoney(kpis.stock_value)}</p>
            </div>
          </div>

          {/* 30-day Sales Trend */}
          <div className="card p-5">
            <h2 className="mb-4 text-base font-semibold text-slate-900">Sales trend (last 30 days)</h2>
            {!hasTrendSales ? (
              <div className="flex h-[260px] items-center justify-center text-sm text-slate-500">
                No data yet. Place your first order to see insights.
              </div>
            ) : (
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trendData} margin={{ top: 8, right: 16, left: 8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} minTickGap={24} />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      tickFormatter={(v) => formatShortMoney(v)}
                      width={56}
                    />
                    <Tooltip
                      formatter={(val) => [formatMoney(val), 'Sales']}
                      labelFormatter={(label) => `Date: ${label}`}
                    />
                    <Line
                      type="monotone"
                      dataKey="sales"
                      stroke="#4f46e5"
                      strokeWidth={2}
                      dot={false}
                      activeDot={{ r: 5 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Two Charts Side by Side */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Top Products Bar */}
            <div className="card p-5">
              <h2 className="mb-4 text-base font-semibold text-slate-900">
                Top products (last 30 days)
              </h2>
              {topProducts.length === 0 ? (
                <div className="flex h-[260px] items-center justify-center text-sm text-slate-500">
                  No data yet. Place your first order to see insights.
                </div>
              ) : (
                <div className="h-[260px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={topProducts} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="shortName" tick={{ fontSize: 11, fill: '#64748b' }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                      <Tooltip
                        formatter={(val) => [`${val} units`, 'Sold']}
                        labelFormatter={(_l, payload) => payload?.[0]?.payload?.name || ''}
                      />
                      <Bar dataKey="units" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* Orders by Status Donut */}
            <div className="card p-5">
              <h2 className="mb-4 text-base font-semibold text-slate-900">Orders by status</h2>
              {ordersByStatus.length === 0 ? (
                <div className="flex h-[260px] items-center justify-center text-sm text-slate-500">
                  No data yet. Place your first order to see insights.
                </div>
              ) : (
                <div className="h-[260px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={ordersByStatus}
                        dataKey="count"
                        nameKey="status"
                        cx="50%"
                        cy="46%"
                        innerRadius={55}
                        outerRadius={85}
                        paddingAngle={2}
                      >
                        {ordersByStatus.map((entry) => (
                          <Cell
                            key={entry.status}
                            fill={ORDER_STATUS_HEX[entry.status] || '#64748b'}
                          />
                        ))}
                      </Pie>
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* Bottom Widgets: Recent Orders + Low Stock */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Recent Orders */}
            <div className="card overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
                <h2 className="text-base font-semibold text-slate-900">Recent orders</h2>
                <Link to="/orders" className="text-xs font-medium text-indigo-600 hover:text-indigo-500">
                  View all →
                </Link>
              </div>
              {recentOrders.length === 0 ? (
                <div className="px-5 py-10 text-center">
                  <p className="text-sm text-slate-500">No orders yet</p>
                  {canOrder && (
                    <Link to="/orders/new" className="btn-primary mt-3">
                      <Plus className="h-4 w-4" />
                      Create your first order
                    </Link>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {recentOrders.map((o) => (
                    <div key={o.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                      <div className="min-w-0">
                        <Link
                          to={`/orders/${o.id}`}
                          className="font-semibold text-indigo-600 hover:text-indigo-500"
                        >
                          {o.order_no}
                        </Link>
                        <p className="truncate text-xs text-slate-500">
                          {o.customer_name || 'Walk-in'} · {formatDateTime(o.created_at)}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        <span className="font-semibold text-slate-900">{formatMoney(o.total)}</span>
                        <StatusBadge value={o.status} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Low-stock Widget */}
            <div className="card overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
                <h2 className="text-base font-semibold text-slate-900">Low-stock alerts</h2>
                <Link
                  to="/inventory/low-stock"
                  className="text-xs font-medium text-indigo-600 hover:text-indigo-500"
                >
                  View all →
                </Link>
              </div>
              {lowStockItems.length === 0 ? (
                <div className="px-5 py-10 text-center text-sm text-slate-500">
                  All products are sufficiently stocked
                </div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {lowStockItems.map((p) => (
                    <div key={p.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                      <div className="min-w-0">
                        <Link
                          to={`/products/${p.id}`}
                          className="block truncate font-semibold text-slate-900 hover:text-indigo-600"
                        >
                          {p.name}
                        </Link>
                        <p className="text-xs text-slate-500">
                          Stock:{' '}
                          <span className={`font-semibold ${p.on_hand <= 0 ? 'text-red-600' : 'text-amber-600'}`}>
                            {p.on_hand}
                          </span>{' '}
                          / {p.reorder_level}
                        </p>
                      </div>
                      {canAdjust && (
                        <button
                          type="button"
                          onClick={() => setAdjustProduct(p)}
                          className="btn-secondary shrink-0 px-3 py-1 text-xs"
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5" />
                          Adjust
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <AdjustStockModal
        open={Boolean(adjustProduct)}
        onClose={() => setAdjustProduct(null)}
        product={adjustProduct}
      />

      <CustomerFormModal
        open={customerModalOpen}
        onClose={() => setCustomerModalOpen(false)}
      />
    </div>
  );
}
