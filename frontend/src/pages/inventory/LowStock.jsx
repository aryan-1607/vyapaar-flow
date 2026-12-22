import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { inventoryApi } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { can } from '../../utils/permissions';
import { PageHeader } from '../../components/PageHeader';
import { DataTable } from '../../components/DataTable';
import { AdjustStockModal } from './AdjustStockModal';

export function LowStock() {
  const { user } = useAuth();
  const canAdjust = can(user?.role, 'stock:adjust');
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    document.title = 'Low Stock — VyaparFlow';
  }, []);

  const { data: items, isLoading, error } = useQuery({
    queryKey: ['low-stock'],
    queryFn: inventoryApi.lowStock,
  });

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items || [];
    return (items || []).filter((r) => {
      const shortage = Math.max(0, r.reorder_level - r.on_hand);
      return (
        String(r.name || '').toLowerCase().includes(q) ||
        String(r.sku || '').toLowerCase().includes(q) ||
        String(r.on_hand).includes(q) ||
        String(r.reorder_level).includes(q) ||
        String(shortage).includes(q)
      );
    });
  }, [items, search]);

  const columns = [
    {
      key: 'name',
      header: 'Product',
      render: (r) => (
        <Link to={`/products/${r.id}`} className="font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-500">
          {r.name}
        </Link>
      ),
    },
    { key: 'sku', header: 'SKU' },
    {
      key: 'on_hand',
      header: 'On hand',
      render: (r) => (
        <span className={`font-semibold ${r.on_hand <= 0 ? 'text-red-600 dark:text-red-400' : 'text-amber-600 dark:text-amber-400'}`}>
          {r.on_hand}
        </span>
      ),
    },
    { key: 'reorder_level', header: 'Reorder level' },
    {
      key: 'shortage',
      header: 'Shortage',
      render: (r) => (
        <span className="font-medium text-slate-900 dark:text-slate-100">
          {Math.max(0, r.reorder_level - r.on_hand)}
        </span>
      ),
    },
    ...(canAdjust
      ? [
          {
            key: 'actions',
            header: 'Action',
            isAction: true,
            render: (r) => (
              <button
                type="button"
                onClick={() => setSelectedProduct(r)}
                className="btn-primary px-3 py-1 text-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                Add stock
              </button>
            ),
          },
        ]
      : []),
  ];

  return (
    <div>
      <PageHeader
        title="Low Stock"
        subtitle="Products at or below their reorder level"
        actions={
          <Link to="/inventory" className="btn-secondary">
            ← Back to Inventory
          </Link>
        }
      />

      <div className="card mb-4 p-3.5">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by product, SKU, on hand, reorder level, or shortage..."
            className="input pl-9"
          />
        </div>
      </div>

      <DataTable
        columns={columns}
        rows={filteredItems}
        loading={isLoading}
        error={error}
        emptyMessage={search.trim() ? 'No matching low-stock products.' : 'All products are sufficiently stocked.'}
      />

      <AdjustStockModal
        open={Boolean(selectedProduct)}
        onClose={() => setSelectedProduct(null)}
        product={selectedProduct}
      />
    </div>
  );
}
