import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import toast from 'react-hot-toast';
import { productsApi } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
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
      header: 'Name',
      render: (row) => (
        <Link to={`/products/${row.id}`} className="font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-500">
          {row.name}
        </Link>
      ),
    },
    { key: 'sku', header: 'SKU' },
    {
      key: 'sell_price',
      header: 'Price',
      render: (row) => formatMoney(row.sell_price),
    },
    {
      key: 'on_hand',
      header: 'On hand',
      render: (row) => <span className="font-semibold text-slate-900 dark:text-slate-100">{row.on_hand} {row.unit}</span>,
    },
    {
      key: 'stock',
      header: 'Stock',
      render: (row) => <StatusBadge value={getStockStatus(row.on_hand, row.reorder_level)} />,
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <StatusBadge value={row.status} />,
    },
    ...(canWrite
      ? [
          {
            key: 'actions',
            header: 'Actions',
            isAction: true,
            render: (row) => (
              <div className="flex items-center gap-2">
                <Link
                  to={`/products/${row.id}/edit`}
                  className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-500"
                >
                  Edit
                </Link>
                {row.status === 'active' && (
                  <button
                    type="button"
                    onClick={() => setArchiveTarget(row)}
                    className="text-xs font-medium text-red-600 dark:text-red-400 hover:text-red-500"
                  >
                    Archive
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
        title="Products"
        subtitle="Catalog, pricing, and stock levels"
        actions={
          canWrite && (
            <Link to="/products/new" className="btn-primary">
              <Plus className="h-4 w-4" />
              Add product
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
            placeholder="Search by name, SKU, price, on hand, stock, or status..."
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
          <option value="active">Active</option>
          <option value="archived">Archived</option>
          <option value="all">All</option>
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
          Low stock only
        </label>
      </div>

      <DataTable
        columns={columns}
        rows={data?.items || []}
        loading={isLoading}
        error={error}
        emptyMessage={hasFilters ? 'No matching products found.' : 'No products yet. Add your first product.'}
        emptyAction={
          !hasFilters && canWrite ? (
            <Link to="/products/new" className="btn-primary">
              <Plus className="h-4 w-4" />
              Add product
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
        title="Archive product?"
        message={`${archiveTarget?.name || 'This product'} will be archived and hidden from new orders. Past orders will remain intact.`}
        confirmLabel="Archive"
        danger
        loading={archiveMutation.isPending}
      />
    </div>
  );
}
