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
import { useTheme } from '../../theme/ThemeContext';
import { useI18n } from '../../i18n/I18nContext';
import { can } from '../../utils/permissions';
import { formatDateTime, formatMoney, formatShortMoney, toNumber } from '../../utils/format';
import { getErrorMessage } from '../../utils/errors';
import { PageHeader } from '../../components/PageHeader';
import { ORDER_STATUS_HEX, StatusBadge } from '../../components/StatusBadge';
import { AdjustStockModal } from '../inventory/AdjustStockModal';
import { CustomerFormModal } from '../customers/CustomerFormModal';

export function Dashboard() {
  const { user } = useAuth();
  const { isDark } = useTheme();
  const { t, isHindi } = useI18n();
  const [adjustProduct, setAdjustProduct] = useState(null);
  const [customerModalOpen, setCustomerModalOpen] = useState(false);

  const gridStroke = isDark ? '#1e293b' : '#e2e8f0';
  const tickFill = isDark ? '#94a3b8' : '#64748b';
  const tooltipStyle = isDark
    ? { backgroundColor: '#0f172a', borderColor: '#334155', color: '#f1f5f9', borderRadius: '0.5rem' }
    : { borderRadius: '0.5rem' };
  const tooltipLabelStyle = isDark ? { color: '#f8fafc' } : undefined;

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

  const ordersByStatus = (data?.ordersByStatus || []).filter((s) => Number(s.count) > 0);
  const recentOrders = data?.recentOrders || [];
  const lowStockItems = data?.lowStockItems || [];

  return (
    <div>
      <PageHeader
        title={t('dashboard.title')}
        subtitle={t('dashboard.subtitle')}
        actions={
          <>
            {canOrder && (
              <Link to="/orders/new" className="btn-primary">
                <Plus className="h-4 w-4" />
                {t('dashboard.newOrder')}
              </Link>
            )}
            {canProduct && (
              <Link to="/products/new" className="btn-secondary">
                <Plus className="h-4 w-4" />
                {t('dashboard.addProduct')}
              </Link>
            )}
            {canCustomer && (
              <button
                type="button"
                onClick={() => setCustomerModalOpen(true)}
                className="btn-secondary"
              >
                <Plus className="h-4 w-4" />
                {t('customers.add')}
              </button>
            )}
          </>
        }
      />

      {error ? (
        <div className="card border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/15 p-6">
          <p className="text-sm text-red-700 dark:text-red-300">{getErrorMessage(error)}</p>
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
                <div className="h-3 w-24 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
                <div className="mt-3 h-8 w-32 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
              </div>
            ))}
          </div>
          <div className="card p-5">
            <div className="h-[260px] animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
          </div>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="card p-5">
              <div className="h-[260px] animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
            </div>
            <div className="card p-5">
              <div className="h-[260px] animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* 6 KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="card p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {isHindi ? 'आज की बिक्री' : 'Sales today'}
              </p>
              <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">{formatMoney(kpis.sales_today, currency)}</p>
            </div>

            <div className="card p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {isHindi ? 'इस महीने की बिक्री' : 'Sales this month'}
              </p>
              <p className="shimmer mt-2 text-2xl tabular-nums">{formatMoney(kpis.sales_month, currency)}</p>
            </div>

            <div className="card p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {isHindi ? 'इस महीने के ऑर्डर' : 'Orders this month'}
              </p>
              <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">{kpis.orders_month ?? 0}</p>
            </div>

            <div className="card p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {isHindi ? 'बाकी ऑर्डर' : 'Pending orders'}
              </p>
              <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">{kpis.pending_orders ?? 0}</p>
              <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                {isHindi ? 'पक्का + प्रक्रिया में' : 'Confirmed + Processing'}
              </p>
            </div>

            <Link
              to="/inventory/low-stock"
              className={`card block p-5 transition hover:border-slate-300 dark:hover:border-slate-700 ${
                (kpis.low_stock_count ?? 0) > 0 ? 'border-amber-200 dark:border-amber-500/30 bg-amber-50/40 dark:bg-amber-500/15' : ''
              }`}
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  {isHindi ? 'कम स्टॉक वाला सामान' : 'Low-stock items'}
                </p>
                {(kpis.low_stock_count ?? 0) > 0 && (
                  <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                )}
              </div>
              <p
                className={`mt-2 text-2xl font-bold ${
                  (kpis.low_stock_count ?? 0) > 0 ? 'text-amber-700 dark:text-amber-300' : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {kpis.low_stock_count ?? 0}
              </p>
            </Link>

            <div className="card p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {isHindi ? 'कुल स्टॉक की कीमत' : 'Stock value'}
              </p>
              <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">{formatMoney(kpis.stock_value, currency)}</p>
            </div>
          </div>

          {/* 30-day Sales Trend */}
          <div className="card p-5">
            <h2 className="mb-4 text-base font-semibold text-slate-900 dark:text-slate-100">
              {isHindi ? 'बिक्री का रुझान (पिछले 30 दिन)' : 'Sales trend (last 30 days)'}
            </h2>
            {!hasTrendSales ? (
              <div className="flex h-[260px] items-center justify-center text-sm text-slate-500 dark:text-slate-400">
                No data yet. Place your first order to see insights.
              </div>
            ) : (
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trendData} margin={{ top: 8, right: 16, left: 8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: tickFill }} minTickGap={24} />
                    <YAxis
                      tick={{ fontSize: 11, fill: tickFill }}
                      tickFormatter={(v) => formatShortMoney(v, currency)}
                      width={56}
                    />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      labelStyle={tooltipLabelStyle}
                      formatter={(val) => [formatMoney(val, currency), 'Sales']}
                      labelFormatter={(label) => `Date: ${label}`}
                    />
                    <Line
                      type="monotone"
                      dataKey="sales"
                      stroke={isDark ? '#818cf8' : '#4f46e5'}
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
              <h2 className="mb-4 text-base font-semibold text-slate-900 dark:text-slate-100">
                {isHindi ? 'सबसे ज़्यादा बिका सामान (पिछले 30 दिन)' : 'Top products (last 30 days)'}
              </h2>
              {topProducts.length === 0 ? (
                <div className="flex h-[260px] items-center justify-center text-sm text-slate-500 dark:text-slate-400">
                  No data yet. Place your first order to see insights.
                </div>
              ) : (
                <div className="h-[260px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={topProducts} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                      <XAxis dataKey="shortName" tick={{ fontSize: 11, fill: tickFill }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: tickFill }} />
                      <Tooltip cursor={isDark ? { fill: '#1e293b' } : undefined}
                        contentStyle={tooltipStyle}
                        labelStyle={tooltipLabelStyle}
                        formatter={(val) => [`${val} units`, 'Sold']}
                        labelFormatter={(_l, payload) => payload?.[0]?.payload?.name || ''}
                      />
                      <Bar dataKey="units" fill={isDark ? '#818cf8' : '#4f46e5'} radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* Orders by Status Donut */}
            <div className="card p-5">
              <h2 className="mb-4 text-base font-semibold text-slate-900 dark:text-slate-100">
                {isHindi ? 'स्थिति के अनुसार ऑर्डर' : 'Orders by status'}
              </h2>
              {ordersByStatus.length === 0 ? (
                <div className="flex h-[260px] items-center justify-center text-sm text-slate-500 dark:text-slate-400">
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
                      <Tooltip contentStyle={tooltipStyle} itemStyle={isDark ? { color: '#f1f5f9' } : undefined} />
                      <Legend wrapperStyle={{ fontSize: '12px', color: tickFill }} />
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
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {isHindi ? 'हाल के ऑर्डर' : 'Recent orders'}
                </h2>
                <Link to="/orders" className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-500">
                  {isHindi ? 'सभी देखें →' : 'View all →'}
                </Link>
              </div>
              {recentOrders.length === 0 ? (
                <div className="px-5 py-10 text-center">
                  <p className="text-sm text-slate-500 dark:text-slate-400">No orders yet</p>
                  {canOrder && (
                    <Link to="/orders/new" className="btn-primary mt-3">
                      <Plus className="h-4 w-4" />
                      Create your first order
                    </Link>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {recentOrders.map((o) => (
                    <div key={o.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                      <div className="min-w-0">
                        <Link
                          to={`/orders/${o.id}`}
                          className="font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-500"
                        >
                          {o.order_no}
                        </Link>
                        <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                          {o.customer_name || 'Walk-in'} · {formatDateTime(o.created_at)}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">{formatMoney(o.total, currency)}</span>
                        <StatusBadge value={o.status} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Low-stock Widget */}
            <div className="card overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {isHindi ? 'कम स्टॉक अलर्ट' : 'Low-stock alerts'}
                </h2>
                <Link
                  to="/inventory/low-stock"
                  className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-500"
                >
                  {isHindi ? 'सभी देखें →' : 'View all →'}
                </Link>
              </div>
              {lowStockItems.length === 0 ? (
                <div className="px-5 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  All products are sufficiently stocked
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {lowStockItems.map((p) => (
                    <div key={p.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                      <div className="min-w-0">
                        <Link
                          to={`/products/${p.id}`}
                          className="block truncate font-semibold text-slate-900 dark:text-slate-100 hover:text-indigo-600 dark:hover:text-indigo-400"
                        >
                          {p.name}
                        </Link>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {isHindi ? 'स्टॉक:' : 'Stock:'}{' '}
                          <span className={`font-semibold ${p.on_hand <= 0 ? 'text-red-600 dark:text-red-400' : 'text-amber-600 dark:text-amber-400'}`}>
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
                          {isHindi ? 'बदलें' : 'Adjust'}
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
