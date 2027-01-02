import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  Area,
  AreaChart,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  ClipboardCopy,
  Info,
  Package,
  RefreshCw,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { aiApi } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { useTheme } from '../../theme/ThemeContext';
import { useI18n } from '../../i18n/I18nContext';
import { formatDateTime, formatMoney } from '../../utils/format';
import { getErrorMessage } from '../../utils/errors';
import { PageHeader } from '../../components/PageHeader';
import { Spinner } from '../../components/Spinner';

const URGENCY_STYLE = {
  High: 'bg-red-50 dark:bg-red-500/15 text-red-700 dark:text-red-300 ring-red-600/20',
  Medium: 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 ring-amber-600/20',
  Low: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 ring-emerald-600/20',
};

const TONE_STYLE = {
  positive: 'border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/60 dark:bg-emerald-500/10',
  warning: 'border-amber-200 dark:border-amber-500/30 bg-amber-50/60 dark:bg-amber-500/10',
  neutral: 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50',
};

const METRIC_LABELS = {
  revenue: 'Revenue',
  orders: 'Orders',
  avg_order_value: 'Avg order value',
};

const PERIOD_OPTIONS = [
  ['today', 'Today'],
  ['yesterday', 'Yesterday'],
  ['this_week', 'This week'],
  ['last_week', 'Last week'],
  ['this_month', 'This month'],
  ['last_month', 'Last month'],
  ['last_7_days', 'Last 7 days'],
  ['previous_7_days', 'Previous 7 days'],
  ['last_30_days', 'Last 30 days'],
  ['previous_30_days', 'Previous 30 days'],
  ['last_90_days', 'Last 90 days'],
  ['this_year', 'This year'],
  ['all_time', 'All time'],
];

function pctLabel(v) {
  if (v === null || v === undefined) return '—';
  return `${v >= 0 ? '+' : ''}${v}%`;
}

export function AiInsights() {
  const { user } = useAuth();
  const { isDark } = useTheme();
  const { isHindi } = useI18n();
  const currency = user?.organization?.currency || 'INR';
  const [search, setSearch] = useState('');
  const [selectedProductId, setSelectedProductId] = useState('');
  const [horizon, setHorizon] = useState(14);
  const [whyMetric, setWhyMetric] = useState('revenue');
  const [whyA, setWhyA] = useState('this_month');
  const [whyB, setWhyB] = useState('last_month');

  useEffect(() => {
    document.title = 'AI Insights - VyaparFlow';
  }, []);

  const productsQuery = useQuery({
    queryKey: ['ai-products', search],
    queryFn: () => aiApi.products(search),
  });
  const products = productsQuery.data || [];

  useEffect(() => {
    if (!selectedProductId && products.length > 0) {
      setSelectedProductId(products[0].id);
    }
  }, [products, selectedProductId]);

  const forecastQuery = useQuery({
    queryKey: ['ai-forecast', selectedProductId, horizon],
    queryFn: () => aiApi.forecast(selectedProductId, horizon),
    enabled: Boolean(selectedProductId),
  });
  const reorderQuery = useQuery({ queryKey: ['ai-reorder'], queryFn: aiApi.reorderSuggestions });
  const anomaliesQuery = useQuery({ queryKey: ['ai-anomalies'], queryFn: aiApi.anomalies });
  const digestQuery = useQuery({ queryKey: ['ai-digest'], queryFn: aiApi.digest });
  const whyQuery = useQuery({
    queryKey: ['ai-why', whyMetric, whyA, whyB],
    queryFn: () => aiApi.why({ metric: whyMetric, periodA: whyA, periodB: whyB }),
  });

  const suggestions = reorderQuery.data?.suggestions || [];
  const forecast = forecastQuery.data;
  const digest = digestQuery.data;
  const why = whyQuery.data;

  const refreshAll = () => {
    productsQuery.refetch();
    if (selectedProductId) forecastQuery.refetch();
    reorderQuery.refetch();
    anomaliesQuery.refetch();
    digestQuery.refetch();
    whyQuery.refetch();
  };

  const copyReorderList = async () => {
    if (!suggestions.length) return;
    const text = suggestions
      .map(
        (s) =>
          `${s.name} (${s.sku}) - Stock: ${s.onHand}, Safety stock: ${s.safetyStock ?? '-'}, Suggested Order: ${s.suggestedReorderQty} ${s.unit} [${s.urgency}]`
      )
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Reorder list copied to clipboard');
    } catch {
      toast.error('Could not copy to clipboard');
    }
  };

  const fmtWhyValue = (v) => (why && why.metric === 'orders' ? String(v ?? 0) : formatMoney(v || 0, currency));

  return (
    <div className="space-y-6">
      <PageHeader
        title={isHindi ? 'AI सुझाव' : 'AI Insights'}
        subtitle={
          isHindi
            ? 'दैनिक कार्यक्षेत्र सारांश, बदलाव के कारण, मांग पूर्वानुमान, रीऑर्डर सुझाव और असामान्य गतिविधि अलर्ट'
            : 'Proactive workspace digest, change drivers, demand forecasts, reorder suggestions and unusual activity alerts'
        }
        actions={
          <button type="button" onClick={refreshAll} className="btn-secondary">
            <RefreshCw className="h-4 w-4" />
            {isHindi ? 'रीफ़्रेश करें' : 'Refresh'}
          </button>
        }
      />

      {/* Proactive Workspace Digest */}
      <div className="card p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {isHindi ? 'दैनिक कार्यक्षेत्र सारांश' : 'Daily workspace digest'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isHindi
                  ? 'आज जिस पर ध्यान देना ज़रूरी है — हर संख्या आपके कार्यक्षेत्र डेटा से आती है'
                  : 'What needs your attention today — every number comes from your workspace data'}
              </p>
            </div>
          </div>
          {digest?.generatedAt && (
            <span className="text-[11px] text-slate-400 dark:text-slate-500">
              {isHindi ? `तैयार: ${formatDateTime(digest.generatedAt)}` : `Generated ${formatDateTime(digest.generatedAt)}`}
            </span>
          )}
        </div>

        {digestQuery.isLoading ? (
          <div className="flex justify-center py-10">
            <Spinner size="md" />
          </div>
        ) : digestQuery.error ? (
          <div className="rounded-lg border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/15 p-4 text-sm text-red-700 dark:text-red-300">
            {getErrorMessage(digestQuery.error)}
          </div>
        ) : digest ? (
          <>
            <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">{digest.narrative}</p>

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{isHindi ? 'आय (महीना)' : 'Revenue (month)'}</p>
                <p className="mt-1 text-base font-bold text-slate-900 dark:text-slate-100">
                  {formatMoney(digest.metrics.month_revenue, digest.currency || currency)}
                </p>
                <p className="text-[11px] text-slate-400 dark:text-slate-500">
                  {digest.metrics.month_orders} {isHindi ? 'ऑर्डर' : 'orders'}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{isHindi ? 'पिछले महीने की तुलना में' : 'vs last month'}</p>
                <p className="mt-1 text-base font-bold text-slate-900 dark:text-slate-100">
                  {pctLabel(digest.metrics.revenue_pct_change)}
                </p>
                <p className="text-[11px] text-slate-400 dark:text-slate-500">
                  {digest.metrics.revenue_delta >= 0 ? '+' : '-'}
                  {formatMoney(Math.abs(digest.metrics.revenue_delta), digest.currency || currency)}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{isHindi ? 'कुल लाभ' : 'Gross profit'}</p>
                <p className="mt-1 text-base font-bold text-slate-900 dark:text-slate-100">
                  {formatMoney(digest.metrics.gross_profit, digest.currency || currency)}
                </p>
                <p className="text-[11px] text-slate-400 dark:text-slate-500">{digest.metrics.margin_pct}% {isHindi ? 'मार्जिन' : 'margin'}</p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{isHindi ? 'बकाया राशि' : 'Receivables'}</p>
                <p className="mt-1 text-base font-bold text-slate-900 dark:text-slate-100">
                  {formatMoney(digest.metrics.receivables_outstanding, digest.currency || currency)}
                </p>
                <p className="text-[11px] text-slate-400 dark:text-slate-500">
                  {isHindi
                    ? `${digest.metrics.unpaid_orders} अवैतनिक, ${digest.metrics.partial_orders} आंशिक`
                    : `${digest.metrics.unpaid_orders} unpaid, ${digest.metrics.partial_orders} partial`}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{isHindi ? 'कम स्टॉक' : 'Low stock'}</p>
                <p className="mt-1 text-base font-bold text-slate-900 dark:text-slate-100">
                  {digest.metrics.low_stock_count}
                </p>
                <p className="text-[11px] text-slate-400 dark:text-slate-500">
                  {digest.metrics.out_of_stock_count} {isHindi ? 'स्टॉक ख़त्म' : 'out of stock'}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{isHindi ? 'रीऑर्डर' : 'Reorders'}</p>
                <p className="mt-1 text-base font-bold text-slate-900 dark:text-slate-100">
                  {digest.metrics.reorder_count}
                </p>
                <p className="text-[11px] text-slate-400 dark:text-slate-500">
                  {digest.metrics.high_urgency_reorders} {isHindi ? 'उच्च प्राथमिकता' : 'high urgency'}
                </p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-3">
              <div className="space-y-2 lg:col-span-2">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {(digest.highlights || []).slice(0, 8).map((h) => (
                    <div key={h.id} className={`rounded-lg border p-3 ${TONE_STYLE[h.tone] || TONE_STYLE.neutral}`}>
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">{h.title}</p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{h.detail}</p>
                    </div>
                  ))}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {isHindi ? 'आय · पिछले 7 दिन' : 'Revenue · last 7 days'}
                </p>
                <div className="mt-2 h-36 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={digest.sparkline || []} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                      <XAxis dataKey="day" hide />
                      <YAxis hide />
                      <Tooltip
                        formatter={(v) => [formatMoney(v, digest.currency || currency), 'Revenue']}
                        labelFormatter={(d) => `Day ${d}`}
                        contentStyle={
                          isDark
                            ? { backgroundColor: '#0f172a', borderColor: '#334155', color: '#f1f5f9', borderRadius: '0.5rem' }
                            : { borderRadius: '0.5rem' }
                        }
                      />
                      <Area
                        type="monotone"
                        dataKey="revenue"
                        stroke={isDark ? '#818cf8' : '#4f46e5'}
                        fill={isDark ? '#6366f1' : '#c7d2fe'}
                        fillOpacity={0.35}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-2 flex justify-between text-[11px] text-slate-400 dark:text-slate-500">
                  <span>{digest.sparkline?.[0]?.day || ''}</span>
                  <span>{digest.sparkline?.[digest.sparkline.length - 1]?.day || ''}</span>
                </div>
              </div>
            </div>
          </>
        ) : null}
      </div>

      {/* Why did it change? */}
      <div className="card p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {isHindi ? 'यह क्यों बदला?' : 'Why did it change?'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isHindi
                  ? 'ऑर्डर की मात्रा बनाम औसत ऑर्डर मूल्य का प्रभाव, और वे उत्पाद जिन्होंने संख्या बदली'
                  : 'Order volume vs average order value effects, plus the products that moved the number'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select value={whyMetric} onChange={(e) => setWhyMetric(e.target.value)} className="input w-40 py-1.5 text-xs">
              {Object.entries(METRIC_LABELS).map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
            <select value={whyA} onChange={(e) => setWhyA(e.target.value)} className="input w-36 py-1.5 text-xs">
              {PERIOD_OPTIONS.map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
            <span className="text-slate-400 dark:text-slate-500">vs</span>
            <select value={whyB} onChange={(e) => setWhyB(e.target.value)} className="input w-36 py-1.5 text-xs">
              {PERIOD_OPTIONS.map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
          </div>
        </div>

        {whyQuery.isLoading ? (
          <div className="flex justify-center py-10"><Spinner size="md" /></div>
        ) : whyQuery.error ? (
          <div className="rounded-lg border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/15 p-4 text-sm text-red-700 dark:text-red-300">
            {getErrorMessage(whyQuery.error)}
          </div>
        ) : why ? (
          <>
            <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">{why.narrative}</p>

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{why.periodA?.label}</p>
                <p className="mt-1 text-lg font-bold text-slate-900 dark:text-slate-100">{fmtWhyValue(why.current)}</p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{why.periodB?.label}</p>
                <p className="mt-1 text-lg font-bold text-slate-900 dark:text-slate-100">{fmtWhyValue(why.previous)}</p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{isHindi ? 'बदलाव' : 'Change'}</p>
                <p className={`mt-1 flex items-center gap-1 text-lg font-bold ${why.delta >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                  {why.delta >= 0 ? <ArrowUpRight className="h-4 w-4" /> : <ArrowDownRight className="h-4 w-4" />}
                  {why.delta >= 0 ? '+' : '-'}
                  {why.metric === 'orders' ? Math.abs(why.delta) : formatMoney(Math.abs(why.delta), currency)}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Change %</p>
                <p className={`mt-1 text-lg font-bold ${(why.pct_change ?? 0) >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                  {pctLabel(why.pct_change)}
                </p>
              </div>
            </div>

            {why.decomposition && (
              <div className="mt-3 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                <div className="rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700">
                  <span className="font-medium text-slate-700 dark:text-slate-200">Order volume effect: </span>
                  <span className="text-slate-600 dark:text-slate-300">
                    {formatMoney(why.decomposition.orders_effect, currency)} ({why.decomposition.orders_current} vs {why.decomposition.orders_previous} orders)
                  </span>
                </div>
                <div className="rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700">
                  <span className="font-medium text-slate-700 dark:text-slate-200">Average order value effect: </span>
                  <span className="text-slate-600 dark:text-slate-300">
                    {formatMoney(why.decomposition.aov_effect, currency)} ({formatMoney(why.decomposition.avg_order_value_current, currency)} vs {formatMoney(why.decomposition.avg_order_value_previous, currency)})
                  </span>
                </div>
              </div>
            )}

            {(why.drivers || []).length > 0 && (
              <div className="mt-4 overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm dark:divide-slate-800">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-2.5">Product driver</th>
                      <th className="px-4 py-2.5 text-right">{why.periodA?.label}</th>
                      <th className="px-4 py-2.5 text-right">{why.periodB?.label}</th>
                      <th className="px-4 py-2.5 text-right">Change</th>
                      <th className="px-4 py-2.5 text-right">Units</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800 dark:bg-slate-900">
                    {why.drivers.map((d) => (
                      <tr key={d.id}>
                        <td className="px-4 py-2.5">
                          <Link to={`/products/${d.id}`} className="font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400">
                            {d.name}
                          </Link>
                          <span className="ml-1.5 text-xs text-slate-400 dark:text-slate-500">{d.sku}</span>
                        </td>
                        <td className="px-4 py-2.5 text-right text-slate-700 dark:text-slate-300">
                          {why.metric === 'orders' ? d.orders_current : why.metric === 'avg_order_value' ? formatMoney(d.revenue_current, currency) : formatMoney(d.current, currency)}
                        </td>
                        <td className="px-4 py-2.5 text-right text-slate-700 dark:text-slate-300">
                          {why.metric === 'orders' ? d.orders_previous : why.metric === 'avg_order_value' ? formatMoney(d.revenue_previous, currency) : formatMoney(d.previous, currency)}
                        </td>
                        <td className={`px-4 py-2.5 text-right font-semibold ${d.delta >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                          {d.delta >= 0 ? '+' : '-'}
                          {why.metric === 'orders' ? Math.abs(d.delta) : formatMoney(Math.abs(d.delta), currency)}
                        </td>
                        <td className="px-4 py-2.5 text-right text-slate-600 dark:text-slate-400">
                          {d.units_current} vs {d.units_previous}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        ) : null}
      </div>

      {/* Forecast Card */}
      <div className="card p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Demand Forecast</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Backtest-selected model with 80% / 95% prediction intervals and statistical safety stock
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter product..."
              className="input w-44 py-1.5 text-xs"
            />
            <select
              value={selectedProductId}
              onChange={(e) => setSelectedProductId(e.target.value)}
              className="input w-56 py-1.5 text-xs"
            >
              {!products.length && <option value="">No active products</option>}
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.sku})
                </option>
              ))}
            </select>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-800 dark:bg-slate-800/50">
              {[7, 14, 30].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setHorizon(d)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                    horizon === d
                      ? 'bg-indigo-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {d}d
                </button>
              ))}
            </div>
          </div>
        </div>

        {productsQuery.isLoading || (selectedProductId && forecastQuery.isLoading) ? (
          <div className="flex justify-center py-16">
            <Spinner size="md" />
          </div>
        ) : !products.length ? (
          <div className="py-12 text-center">
            <Package className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-300">No products to forecast yet</p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Add products and place some orders to see AI demand forecasts.</p>
            <Link to="/products/new" className="btn-primary mt-4 text-xs">
              Add your first product
            </Link>
          </div>
        ) : forecastQuery.error ? (
          <div className="rounded-lg border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/15 p-4 text-sm text-red-700 dark:text-red-300">
            {getErrorMessage(forecastQuery.error)}
          </div>
        ) : forecast ? (
          <>
            {forecast.coldStart && (
              <div className="mb-4 flex items-start gap-2 rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/15 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>
                  Limited sales history for this product ({forecast.nonZeroDays} active sales days). This forecast is a rough estimate until more order data is collected.
                </span>
              </div>
            )}

            <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Forecast demand ({horizon}d)</p>
                <p className="mt-1 text-lg font-bold text-slate-900 dark:text-slate-100">
                  {forecast.metrics.forecastDemand} {forecast.product.unit}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Days of stock left</p>
                <p className="mt-1 text-lg font-bold text-slate-900 dark:text-slate-100">
                  {forecast.metrics.daysOfStockLeft === null ? '-' : `${forecast.metrics.daysOfStockLeft} days`}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Suggested reorder</p>
                <p className="mt-1 text-lg font-bold text-indigo-700 dark:text-indigo-300">
                  {forecast.metrics.suggestedReorderQty} {forecast.product.unit}
                </p>
                <p className="text-[11px] text-slate-400 dark:text-slate-500">
                  incl. safety stock {forecast.metrics.safetyStock ?? forecast.safetyStock ?? 0}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Holdout accuracy</p>
                <p className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100">
                  WAPE {forecast.metrics.wape === null || forecast.metrics.wape === undefined ? '-' : `${forecast.metrics.wape}%`}
                  {' · '}MASE {forecast.metrics.mase === null || forecast.metrics.mase === undefined ? '-' : forecast.metrics.mase}
                </p>
                <p className="text-[11px] text-slate-400 dark:text-slate-500">
                  sMAPE {forecast.metrics.smape === null || forecast.metrics.smape === undefined ? '-' : `${forecast.metrics.smape}%`} · MAE {forecast.metrics.mae ?? '-'}
                </p>
              </div>
            </div>

            <div className="mb-4 flex flex-wrap gap-2 text-[11px]">
              <span className="rounded-full bg-indigo-50 px-2.5 py-1 font-medium text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                Model: {forecast.model}
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                Safety stock {forecast.metrics.safetyStock ?? forecast.safetyStock ?? 0} {forecast.product.unit}
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                Lead time {forecast.leadTimeDays ?? forecast.metrics.leadTimeDays ?? 7}d · service level {Math.round((forecast.serviceLevel ?? forecast.metrics.serviceLevel ?? 0.95) * 100)}%
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                Interval: 80% &amp; 95% residual bands
              </span>
            </div>

            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={forecast.chart} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#1e293b' : '#e2e8f0'} />
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }} tickFormatter={(d) => d.slice(5)} />
                  <YAxis tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }} allowDecimals={false} />
                  <Tooltip
                    contentStyle={
                      isDark
                        ? { backgroundColor: '#0f172a', borderColor: '#334155', color: '#f1f5f9', borderRadius: '0.5rem' }
                        : { borderRadius: '0.5rem' }
                    }
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Area
                    type="monotone"
                    dataKey="upper"
                    name="Upper band (80%)"
                    stroke="none"
                    fill={isDark ? '#6366f1' : '#c7d2fe'}
                    fillOpacity={isDark ? 0.2 : 0.35}
                    connectNulls
                  />
                  <Area
                    type="monotone"
                    dataKey="lower"
                    name="Lower band (80%)"
                    stroke="none"
                    fill={isDark ? '#050E1C' : '#ffffff'}
                    fillOpacity={1}
                    connectNulls
                  />
                  <Line
                    type="monotone"
                    dataKey="upper95"
                    name="Upper band (95%)"
                    stroke={isDark ? '#475569' : '#a5b4fc'}
                    strokeWidth={1}
                    strokeDasharray="2 3"
                    dot={false}
                    connectNulls
                  />
                  <Line
                    type="monotone"
                    dataKey="actual"
                    name="Actual sold"
                    stroke={isDark ? '#e2e8f0' : '#0f172a'}
                    strokeWidth={2}
                    dot={false}
                    connectNulls={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="forecast"
                    name="Forecast"
                    stroke={isDark ? '#818cf8' : '#4f46e5'}
                    strokeWidth={2.5}
                    strokeDasharray="5 4"
                    dot={{ r: 2 }}
                    connectNulls={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 dark:text-slate-500">
              <span>Model: {forecast.model}</span>
              <span>Last updated: {formatDateTime(forecast.lastUpdated)}</span>
            </div>

            {forecast.backtest?.candidates?.length > 0 && (
              <div className="mt-5">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Backtest model comparison (holdout {forecast.backtest.holdoutDays} days)
                </h3>
                <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-xs dark:divide-slate-800">
                    <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
                      <tr>
                        <th className="px-3 py-2">Model</th>
                        <th className="px-3 py-2 text-right">WAPE</th>
                        <th className="px-3 py-2 text-right">sMAPE</th>
                        <th className="px-3 py-2 text-right">MASE</th>
                        <th className="px-3 py-2 text-right">MAE</th>
                        <th className="px-3 py-2 text-right">80% coverage</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {forecast.backtest.candidates.map((c) => (
                        <tr key={c.model} className={c.selected ? 'bg-indigo-50/60 dark:bg-indigo-500/10' : ''}>
                          <td className="px-3 py-2 font-medium text-slate-800 dark:text-slate-200">
                            {c.label}
                            {c.selected && (
                              <span className="ml-2 rounded-full bg-indigo-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">selected</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right">{c.wape === null ? '-' : `${c.wape}%`}</td>
                          <td className="px-3 py-2 text-right">{c.smape === null ? '-' : `${c.smape}%`}</td>
                          <td className="px-3 py-2 text-right">{c.mase ?? '-'}</td>
                          <td className="px-3 py-2 text-right">{c.mae ?? '-'}</td>
                          <td className="px-3 py-2 text-right">{c.coverage === null ? '-' : `${Math.round(c.coverage * 100)}%`}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        ) : null}
      </div>

      {/* Reorder Suggestions Table */}
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Reorder Suggestions</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Prioritized restock list using forecast demand over 14 days plus statistical safety stock
                {reorderQuery.data?.leadTimeDays ? ` (lead time ${reorderQuery.data.leadTimeDays}d, service level ${Math.round((reorderQuery.data.serviceLevel || 0.95) * 100)}%)` : ''}
              </p>
            </div>
          </div>
          {suggestions.length > 0 && (
            <button type="button" onClick={copyReorderList} className="btn-secondary text-xs">
              <ClipboardCopy className="h-3.5 w-3.5" />
              Copy as list
            </button>
          )}
        </div>

        {reorderQuery.isLoading ? (
          <div className="flex justify-center py-12">
            <Spinner size="md" />
          </div>
        ) : reorderQuery.error ? (
          <div className="p-6 text-sm text-red-700 dark:text-red-300">{getErrorMessage(reorderQuery.error)}</div>
        ) : !suggestions.length ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            All products look healthy right now. No reorders suggested.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm dark:divide-slate-800">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3 text-right">Stock</th>
                  <th className="px-4 py-3 text-right">Safety stock</th>
                  <th className="px-4 py-3 text-right">Days left</th>
                  <th className="px-4 py-3 text-right">14d Forecast</th>
                  <th className="px-4 py-3 text-right">Suggested Qty</th>
                  <th className="px-4 py-3 text-right">Est. Cost</th>
                  <th className="px-4 py-3">Urgency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800 dark:bg-slate-900">
                {suggestions.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="px-4 py-3">
                      <Link to={`/products/${s.id}`} className="font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400">
                        {s.name}
                      </Link>
                      <p className="text-xs text-slate-400 dark:text-slate-500">
                        {s.sku}
                        {s.coldStart ? ' · low data' : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-slate-900 dark:text-slate-100">
                      {s.onHand} {s.unit}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700 dark:text-slate-300">
                      {s.safetyStock === undefined ? '-' : `${s.safetyStock} ${s.unit}`}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700 dark:text-slate-300">
                      {s.daysOfStockLeft === null ? '-' : `${s.daysOfStockLeft}d`}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700 dark:text-slate-300">{s.forecastDemand14d}</td>
                    <td className="px-4 py-3 text-right font-semibold text-indigo-700 dark:text-indigo-300">
                      {s.suggestedReorderQty} {s.unit}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700 dark:text-slate-300">
                      {formatMoney(s.estimatedCost, currency)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${URGENCY_STYLE[s.urgency] || URGENCY_STYLE.Low}`}
                      >
                        {s.urgency}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Anomalies */}
      {anomaliesQuery.data &&
        (anomaliesQuery.data.largeOrders?.length > 0 || anomaliesQuery.data.stockDrops?.length > 0) && (
          <div className="card p-6">
            <div className="mb-3 flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-500" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Detected Anomalies (Last 30 Days)</h2>
            </div>
            {anomaliesQuery.data.narrative && (
              <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50/60 px-3.5 py-2.5 text-xs leading-relaxed text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                {anomaliesQuery.data.narrative}
              </p>
            )}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {anomaliesQuery.data.largeOrders?.map((o) => (
                <div key={o.id} className="rounded-lg border border-amber-200 bg-amber-50/50 p-3.5 text-sm dark:border-amber-500/30 dark:bg-amber-500/15">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    Unusually large order:{' '}
                    <Link to={`/orders/${o.id}`} className="text-indigo-600 hover:underline dark:text-indigo-400">
                      {o.orderNo}
                    </Link>
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                    Total {formatMoney(o.total, currency)} vs avg {formatMoney(o.avgTotal, currency)}
                  </p>
                </div>
              ))}
              {anomaliesQuery.data.stockDrops?.map((m) => (
                <div key={m.id} className="rounded-lg border border-red-200 bg-red-50/50 p-3.5 text-sm dark:border-red-500/30 dark:bg-red-500/15">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    Large stock drop ({m.quantity}) - {m.productName}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                    {m.type}: {m.note}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
    </div>
  );
}
