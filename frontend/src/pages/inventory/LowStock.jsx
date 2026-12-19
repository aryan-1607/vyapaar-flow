import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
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

  useEffect(() => {
    document.title = 'Low Stock — VyaparFlow';
  }, []);

  const { data: items, isLoading, error } = useQuery({
    queryKey: ['low-stock'],
    queryFn: inventoryApi.lowStock,
  });

  const columns = [
    {
      key: 'name',
      header: 'Product',
      render: (r) => (
        <Link to={`/products/${r.id}`} className="font-semibold text-indigo-600 hover:text-indigo-500">
          {r.name}
        </Link>
      ),
    },
    { key: 'sku', header: 'SKU' },
    {
      key: 'on_hand',
      header: 'On hand',
      render: (r) => (
        <span className={`font-semibold ${r.on_hand <= 0 ? 'text-red-600' : 'text-amber-600'}`}>
          {r.on_hand}
        </span>
      ),
    },
    { key: 'reorder_level', header: 'Reorder level' },
    {
      key: 'shortage',
      header: 'Shortage',
      render: (r) => (
        <span className="font-medium text-slate-900">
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

      <DataTable
        columns={columns}
        rows={items || []}
        loading={isLoading}
        error={error}
        emptyMessage="All products are sufficiently stocked."
      />

      <AdjustStockModal
        open={Boolean(selectedProduct)}
        onClose={() => setSelectedProduct(null)}
        product={selectedProduct}
      />
    </div>
  );
}
