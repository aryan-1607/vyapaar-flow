import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import toast from 'react-hot-toast';
import { productsApi } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { useI18n } from '../../i18n/I18nContext';
import { can } from '../../utils/permissions';
import { formatMoney, getStockStatus } from '../../utils/format';
import { getErrorMessage } from '../../utils/errors';
import { useDebounce } from '../../hooks/useDebounce';
import { PageHeader } from '../../components/PageHeader';
import { DataTable } from '../../components/DataTable';
import { StatusBadge } from '../../components/StatusBadge';
import { ConfirmDialog } from '../../components/ConfirmDialog';

export function ProductsList() {
  const { user } = useAuth();
  const { t, isHindi } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const canWrite = can(user?.role, 'product:write');

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('active');
  const [lowStock, setLowStock] = useState(false);
  const [page, setPage] = useState(1);
  const [archiveTarget, setArchiveTarget] = useState(null);

  const debouncedSearch = useDebounce(search, 300);

  useEffect(() => {
    document.title = 'Products — VyaparFlow';
  }, []);

  const params = {
    search: debouncedSearch,
    status,
    lowStock: lowStock ? true : undefined,
    page,
    limit: 20,
  };

  const { data, isLoading, error } = useQuery({
    queryKey: ['products', params],
    queryFn: () => productsApi.list(params),
    placeholderData: keepPreviousData,
  });

  // Reset out-of-range page after archiving the last item on a later page
  useEffect(() => {
    if (data && page > 1) {
      const totalPages = Math.max(1, Math.ceil((data.total || 0) / (data.limit || 20)));
      if (page > totalPages) setPage(totalPages);
    }
  }, [data, page]);

  const hasFilters = Boolean(debouncedSearch || status !== 'active' || lowStock);

  const archiveMutation = useMutation({
    mutationFn: (id) => productsApi.archive(id),
    onSuccess: (_res, id) => {
      toast.success('Product archived');
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['product', id] });
      queryClient.invalidateQueries({ queryKey: ['low-stock'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-summary'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['ai-reorder'] });
      setArchiveTarget(null);
    },
    onError: (err) => {
      toast.error(getErrorMessage(err));
    },
  });

  const columns = [
    {
      key: 'name',
      header: t('common.name'),
      render: (row) => (
        <Link to={`/products/${row.id}`} className="font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-500">
          {row.name}
        </Link>
      ),
    },
    { key: 'sku', header: t('products.sku') },
    {
      key: 'sell_price',
      header: t('common.price'),
      render: (row) => formatMoney(row.sell_price),
    },
    {
      key: 'on_hand',
      header: t('inventory.available'),
      render: (row) => <span className="font-semibold text-slate-900 dark:text-slate-100">{row.on_hand} {row.unit}</span>,
    },
    {
      key: 'stock',
      header: t('products.stock'),
      render: (row) => <StatusBadge value={getStockStatus(row.on_hand, row.reorder_level)} />,
    },
    {
      key: 'status',
      header: t('common.status'),
      render: (row) => <StatusBadge value={row.status} />,
    },
    ...(canWrite
      ? [
          {
            key: 'actions',
            header: t('common.actions'),
            isAction: true,
            render: (row) => (
              <div className="flex items-center gap-2">
                <Link
                  to={`/products/${row.id}/edit`}
                  className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-500"
                >
                  {t('common.edit')}
                </Link>
                {row.status === 'active' && (
                  <button
                    type="button"
                    onClick={() => setArchiveTarget(row)}
                    className="text-xs font-medium text-red-600 dark:text-red-400 hover:text-red-500"
                  >
                    {isHindi ? 'आर्काइव करें' : 'Archive'}
                  </button>
                )}
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <div>
      <PageHeader
        title={t('products.title')}
        subtitle={t('products.subtitle')}
        actions={
          canWrite && (
            <Link to="/products/new" className="btn-primary">
              <Plus className="h-4 w-4" />
              {t('products.add')}
            </Link>
          )
        }
      />

      <div className="card mb-4 flex flex-wrap items-center gap-3 p-3.5">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={isHindi ? 'नाम, SKU, दाम, स्टॉक या स्थिति से खोजें...' : 'Search by name, SKU, price, on hand, stock, or status...'}
            className="input pl-9"
          />
        </div>

        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by status"
          className="input w-auto min-w-[140px]"
        >
          <option value="active">{isHindi ? 'सक्रिय' : 'Active'}</option>
          <option value="archived">{isHindi ? 'आर्काइव' : 'Archived'}</option>
          <option value="all">{t('common.all')}</option>
        </select>

        <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
          <input
            type="checkbox"
            checked={lowStock}
            onChange={(e) => {
              setLowStock(e.target.checked);
              setPage(1);
            }}
            className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-indigo-600 dark:text-indigo-400 focus:ring-indigo-500"
          />
          {isHindi ? 'केवल कम स्टॉक' : 'Low stock only'}
        </label>
      </div>

      <DataTable
        columns={columns}
        rows={data?.items || []}
        loading={isLoading}
        error={error}
        emptyMessage={
          hasFilters
            ? isHindi
              ? 'कोई मिलता-जुलता सामान नहीं मिला।'
              : 'No matching products found.'
            : isHindi
              ? 'अभी कोई सामान नहीं है। पहला सामान जोड़ें।'
              : 'No products yet. Add your first product.'
        }
        emptyAction={
          !hasFilters && canWrite ? (
            <Link to="/products/new" className="btn-primary">
              <Plus className="h-4 w-4" />
              {t('products.add')}
            </Link>
          ) : null
        }
        onRowClick={(row) => navigate(`/products/${row.id}`)}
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

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        onConfirm={() => archiveMutation.mutate(archiveTarget.id)}
        title={isHindi ? 'सामान आर्काइव करें?' : 'Archive product?'}
        message={
          isHindi
            ? `${archiveTarget?.name || 'यह सामान'} आर्काइव हो जाएगा और नए ऑर्डर में नहीं दिखेगा। पुराने ऑर्डर सुरक्षित रहेंगे।`
            : `${archiveTarget?.name || 'This product'} will be archived and hidden from new orders. Past orders will remain intact.`
        }
        confirmLabel={isHindi ? 'आर्काइव करें' : 'Archive'}
        danger
        loading={archiveMutation.isPending}
      />
    </div>
  );
}
