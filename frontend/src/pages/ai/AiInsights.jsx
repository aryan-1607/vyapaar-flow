import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { AlertTriangle, ClipboardCopy, Info, Package, RefreshCw, Sparkles, TrendingUp } from 'lucide-react';
import toast from 'react-hot-toast';
import { aiApi } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { useTheme } from '../../theme/ThemeContext';
import { formatDateTime, formatMoney } from '../../utils/format';
import { getErrorMessage } from '../../utils/errors';
import { PageHeader } from '../../components/PageHeader';
import { Spinner } from '../../components/Spinner';

const URGENCY_STYLE = {
  High: 'bg-red-50 dark:bg-red-500/15 text-red-700 dark:text-red-300 ring-red-600/20',
  Medium: 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 ring-amber-600/20',
  Low: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 ring-emerald-600/20',
};

export function AiInsights() {
  const { user } = useAuth();
  const { isDark } = useTheme();
  const currency = user?.organization?.currency || 'INR';
  const [search, setSearch] = useState('');
  const [selectedProductId, setSelectedProductId] = useState('');
  const [horizon, setHorizon] = useState(14);

  useEffect(() => {
    document.title = 'AI Insights — VyaparFlow';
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

  const reorderQuery = useQuery({
    queryKey: ['ai-reorder'],
    queryFn: aiApi.reorderSuggestions,
  });

  const anomaliesQuery = useQuery({
    queryKey: ['ai-anomalies'],
    queryFn: aiApi.anomalies,
  });

  const suggestions = reorderQuery.data?.suggestions || [];
  const forecast = forecastQuery.data;

  const copyReorderList = async () => {
    if (!suggestions.length) return;
    const text = suggestions
      .map(
        (s) =>
          `${s.name} (${s.sku}) — Stock: ${s.onHand}, Suggested Order: ${s.suggestedReorderQty} ${s.unit} [${s.urgency}]`
      )
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Reorder list copied to clipboard');
    } catch {
      toast.error('Could not copy to clipboard');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Insights"
        subtitle="Demand forecasts, reorder suggestions, and unusual activity alerts"
        actions={
          <button
            type="button"
            onClick={() => {
              productsQuery.refetch();
              if (selectedProductId) forecastQuery.refetch();
              reorderQuery.refetch();
              anomaliesQuery.refetch();
            }}
            className="btn-secondary"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
        }
      />

      {/* Forecast Card */}
      <div className="card p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Demand Forecast</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Historical daily sales vs predicted demand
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
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-0.5">
              {[7, 14, 30].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setHorizon(d)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                    horizon === d
                      ? 'bg-indigo-600 text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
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

            <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-3">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Forecast demand ({horizon}d)</p>
                <p className="mt-1 text-lg font-bold text-slate-900 dark:text-slate-100">
                  {forecast.metrics.forecastDemand} {forecast.product.unit}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-3">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Days of stock left</p>
                <p className="mt-1 text-lg font-bold text-slate-900 dark:text-slate-100">
                  {forecast.metrics.daysOfStockLeft === null ? '—' : `${forecast.metrics.daysOfStockLeft} days`}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-3">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Suggested reorder</p>
                <p className="mt-1 text-lg font-bold text-indigo-700 dark:text-indigo-300">
                  {forecast.metrics.suggestedReorderQty} {forecast.product.unit}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-3">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Accuracy (MAE / MAPE)</p>
                <p className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100">
                  {forecast.metrics.mae !== null ? `${forecast.metrics.mae} u` : '—'}
                  {forecast.metrics.mape !== null ? ` / ${forecast.metrics.mape}%` : ''}
                </p>
              </div>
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
                    name="Upper band"
                    stroke="none"
                    fill={isDark ? '#6366f1' : '#c7d2fe'}
                    fillOpacity={isDark ? 0.2 : 0.35}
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
          </>
        ) : null}
      </div>

      {/* Reorder Suggestions Table */}
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-6 py-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Reorder Suggestions</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Prioritized restock list based on 30-day velocity and safety stock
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
            <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-left text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3 text-right">Stock</th>
                  <th className="px-4 py-3 text-right">Days left</th>
                  <th className="px-4 py-3 text-right">14d Forecast</th>
                  <th className="px-4 py-3 text-right">Suggested Qty</th>
                  <th className="px-4 py-3 text-right">Est. Cost</th>
                  <th className="px-4 py-3">Urgency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                {suggestions.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="px-4 py-3">
                      <Link to={`/products/${s.id}`} className="font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-500">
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
                      {s.daysOfStockLeft === null ? '—' : `${s.daysOfStockLeft}d`}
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
            <div className="mb-4 flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-500" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Detected Anomalies (Last 30 Days)</h2>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {anomaliesQuery.data.largeOrders?.map((o) => (
                <div key={o.id} className="rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50/50 dark:bg-amber-500/15 p-3.5 text-sm">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    Unusually large order:{' '}
                    <Link to={`/orders/${o.id}`} className="text-indigo-600 dark:text-indigo-400 hover:underline">
                      {o.orderNo}
                    </Link>
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                    Total {formatMoney(o.total, currency)} vs avg {formatMoney(o.avgTotal, currency)}
                  </p>
                </div>
              ))}
              {anomaliesQuery.data.stockDrops?.map((m) => (
                <div key={m.id} className="rounded-lg border border-red-200 dark:border-red-500/30 bg-red-50/50 dark:bg-red-500/15 p-3.5 text-sm">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    Large stock drop ({m.quantity}) — {m.productName}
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
