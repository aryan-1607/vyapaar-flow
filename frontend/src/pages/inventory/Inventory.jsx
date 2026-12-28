import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { AlertTriangle, History, Search, SlidersHorizontal } from 'lucide-react';
import { inventoryApi, productsApi } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { useI18n } from '../../i18n/I18nContext';
import { can } from '../../utils/permissions';
import { formatMoney, getStockStatus } from '../../utils/format';
import { useDebounce } from '../../hooks/useDebounce';
import { PageHeader } from '../../components/PageHeader';
import { DataTable } from '../../components/DataTable';
import { Pagination } from '../../components/Pagination';
import { StatusBadge } from '../../components/StatusBadge';
import { AdjustStockModal } from './AdjustStockModal';

export function Inventory() {
  const { user } = useAuth();
  const { t, isHindi } = useI18n();
  const canAdjust = can(user?.role, 'stock:adjust');
  const currency = user?.organization?.currency || 'INR';
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebounce(search, 300);

  useEffect(() => {
    document.title = 'Inventory — VyaparFlow';
  }, []);

  // F19: Uncapped server-side summary across ALL active products
  const { data: summaryData } = useQuery({
    queryKey: ['inventory-summary'],
    queryFn: inventoryApi.summary,
  });

  const { data, isLoading, error } = useQuery({
    queryKey: ['products', { status: 'active', search: debouncedSearch, page, limit: 20, source: 'inventory' }],
    queryFn: () => productsApi.list({ status: 'active', search: debouncedSearch, page, limit: 20 }),
    placeholderData: keepPreviousData,
  });

  const items = data?.items || [];
  const total = data?.total || 0;
  const summary = summaryData || {
    totalProducts: 0,
    totalUnits: 0,
    stockValue: 0,
    lowCount: 0,
    outCount: 0,
  };

  const columns = [
    {
      key: 'name',
      header: t('products.title'),
      render: (r) => (
        <Link to={`/products/${r.id}`} className="font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-500">
          {r.name}
        </Link>
      ),
    },
    { key: 'sku', header: t('products.sku') },
    {
      key: 'on_hand',
      header: t('inventory.available'),
      render: (r) => (
        <span className="font-semibold text-slate-900 dark:text-slate-100">
          {r.on_hand} {r.unit}
        </span>
      ),
    },
    { key: 'reorder_level', header: t('inventory.reorderLevel') },
    {
      key: 'stock',
      header: t('common.status'),
      render: (r) => <StatusBadge value={getStockStatus(r.on_hand, r.reorder_level)} />,
    },
    ...(canAdjust
      ? [
          {
            key: 'actions',
            header: t('common.actions'),
            isAction: true,
            render: (r) => (
              <button
                type="button"
                onClick={() => setSelectedProduct(r)}
                className="btn-secondary px-3 py-1 text-xs"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                {t('inventory.adjustStock')}
              </button>
            ),
          },
        ]
      : []),
  ];

  return (
    <div>
      <PageHeader
        title={t('inventory.title')}
        subtitle={t('inventory.subtitle')}
        actions={
          <>
            <Link to="/inventory/movements" className="btn-secondary">
              <History className="h-4 w-4" />
              {t('inventory.movements')}
            </Link>
            <Link to="/inventory/low-stock" className="btn-secondary">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              {t('inventory.lowStock')}
            </Link>
          </>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        <div className="card p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('dashboard.totalProducts')}</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">{summary.totalProducts}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {isHindi ? 'कुल इकाइयाँ' : 'Total units'}
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">{summary.totalUnits}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {isHindi ? 'स्टॉक की कीमत' : 'Stock value'}
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">{formatMoney(summary.stockValue, currency)}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('inventory.lowStock')}</p>
          <p className="mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400">{summary.lowCount}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('inventory.outOfStock')}</p>
          <p className="mt-1 text-2xl font-bold text-red-600 dark:text-red-400">{summary.outCount}</p>
        </div>
      </div>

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
            placeholder={isHindi ? 'सामान, SKU, मात्रा, रीऑर्डर स्तर या स्थिति से खोजें...' : 'Search by product, SKU, on hand, reorder level, or status...'}
            className="input pl-9"
          />
        </div>
      </div>

      <DataTable
        columns={columns}
        rows={items}
        loading={isLoading}
        error={error}
        emptyMessage={
          debouncedSearch
            ? isHindi
              ? 'कोई मिलता-जुलता सामान नहीं मिला।'
              : 'No matching products found.'
            : isHindi
              ? 'अभी कोई सक्रिय सामान नहीं है।'
              : 'No active products yet.'
        }
      />

      {total > 20 && (
        <div className="mt-4">
          <Pagination page={page} limit={20} total={total} onPageChange={setPage} />
        </div>
      )}

      <AdjustStockModal
        open={Boolean(selectedProduct)}
        onClose={() => setSelectedProduct(null)}
        product={selectedProduct}
      />
    </div>
  );
}
