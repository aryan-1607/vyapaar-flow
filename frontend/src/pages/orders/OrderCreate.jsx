import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Minus, Plus, Search, Trash2, UserPlus } from 'lucide-react';
import toast from 'react-hot-toast';
import { customersApi, ordersApi, productsApi } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { useI18n } from '../../i18n/I18nContext';
import { can } from '../../utils/permissions';
import { formatMoney, toNumber } from '../../utils/format';
import { calculateOrderTotals } from '../../utils/orderTotals';
import { getErrorMessage } from '../../utils/errors';
import { useDebounce } from '../../hooks/useDebounce';
import { PageHeader } from '../../components/PageHeader';
import { CustomerFormModal } from '../customers/CustomerFormModal';

export function OrderCreate() {
  const { user } = useAuth();
  const { isHindi } = useI18n();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const allowed = can(user?.role, 'order:create');
  const initialCustomerId = searchParams.get('customerId');

  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerDropdownOpen, setCustomerDropdownOpen] = useState(false);
  const [quickCustomerOpen, setQuickCustomerOpen] = useState(false);

  const [productSearch, setProductSearch] = useState('');
  const [lines, setLines] = useState([]);
  const [discount, setDiscount] = useState('0');

  const debouncedCustomerSearch = useDebounce(customerSearch, 300);
  const debouncedProductSearch = useDebounce(productSearch, 300);

  useEffect(() => {
    document.title = 'New Order — VyaparFlow';
  }, []);

  // Preselect customer if customerId is passed via query param
  const { data: preselectedCustomer } = useQuery({
    queryKey: ['customer', initialCustomerId],
    queryFn: () => customersApi.get(initialCustomerId),
    enabled: Boolean(initialCustomerId) && allowed,
  });

  useEffect(() => {
    if (preselectedCustomer && !selectedCustomer) {
      setSelectedCustomer(preselectedCustomer);
    }
  }, [preselectedCustomer, selectedCustomer]);

  const { data: customersData } = useQuery({
    queryKey: ['customers', { search: debouncedCustomerSearch, limit: 10, picker: true }],
    queryFn: () => customersApi.list({ search: debouncedCustomerSearch, limit: 10 }),
    enabled: allowed,
  });

  const { data: productsData, refetch: refetchProducts } = useQuery({
    queryKey: ['products', { search: debouncedProductSearch, status: 'active', limit: 10, picker: true }],
    queryFn: () => productsApi.list({ search: debouncedProductSearch, status: 'active', limit: 10 }),
    enabled: allowed,
  });

  const totals = useMemo(
    () => calculateOrderTotals(lines, discount === '' ? 0 : discount),
    [lines, discount]
  );
  const negativeDiscount = discount !== '' && Number(discount) < 0;

  const createMutation = useMutation({
    mutationFn: (payload) => ordersApi.create(payload),
    onSuccess: (created) => {
      toast.success(`Order ${created.order_no} placed`);
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['product'] });
      queryClient.invalidateQueries({ queryKey: ['movements'] });
      queryClient.invalidateQueries({ queryKey: ['low-stock'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-summary'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['customer'] });
      queryClient.invalidateQueries({ queryKey: ['ai-reorder'] });
      navigate(`/orders/${created.id}`);
    },
    onError: async (err) => {
      toast.error(getErrorMessage(err));

      if (err?.code === 'INSUFFICIENT_STOCK' || err?.code === 'PRODUCT_ARCHIVED' || err?.code === 'PRODUCT_NOT_FOUND') {
        queryClient.invalidateQueries({ queryKey: ['products'] });
        refetchProducts();
        const latestList = await Promise.all(
          lines.map((l) => productsApi.get(l.productId).catch(() => null))
        );
        const freshMap = new Map(latestList.filter(Boolean).map((p) => [p.id, p]));
        setLines((prev) =>
          prev
            .filter((l) => {
              const p = freshMap.get(l.productId);
              return p && p.status === 'active';
            })
            .map((l) => {
              const p = freshMap.get(l.productId);
              if (!p) return l;
              const avail = p.on_hand;
              return {
                ...l,
                available: avail,
                qty: avail > 0 ? Math.min(l.qty, avail) : 0,
                warning: avail <= 0 ? 'Out of stock — remove this item' : avail < l.qty ? `Only ${avail} available` : undefined,
              };
            })
        );
      } else if (err?.code === 'CUSTOMER_NOT_FOUND') {
        setSelectedCustomer(null);
      }
    },
  });

  if (!allowed) {
    return <Navigate to="/403" replace />;
  }

  const addProduct = (p) => {
    if (p.on_hand <= 0) return;

    setLines((prev) => {
      const existing = prev.find((l) => l.productId === p.id);
      if (existing) {
        if (existing.qty >= p.on_hand) {
          toast.error(`Only ${p.on_hand} ${p.unit} available`);
          return prev;
        }
        return prev.map((l) =>
          l.productId === p.id
            ? { ...l, qty: l.qty + 1, available: p.on_hand, warning: undefined }
            : l
        );
      }
      return [
        ...prev,
        {
          productId: p.id,
          name: p.name,
          sku: p.sku,
          unit: p.unit,
          unitPrice: toNumber(p.sell_price),
          taxPct: toNumber(p.tax_pct),
          available: p.on_hand,
          qty: 1,
          warning: undefined,
        },
      ];
    });
  };

  const updateLineQty = (productId, rawVal) => {
    setLines((prev) =>
      prev.map((l) => {
        if (l.productId !== productId) return l;
        const parsed = Math.floor(Number(rawVal));
        if (!Number.isFinite(parsed) || parsed < 1) {
          return { ...l, qty: 1, warning: undefined };
        }
        if (parsed > l.available) {
          return { ...l, qty: l.available, warning: `Only ${l.available} available` };
        }
        return { ...l, qty: parsed, warning: undefined };
      })
    );
  };

  const removeLine = (productId) => {
    setLines((prev) => prev.filter((l) => l.productId !== productId));
  };

  const hasInvalidLines =
    lines.length === 0 || lines.some((l) => l.available <= 0 || l.qty < 1 || l.qty > l.available);

  const canPlace = !hasInvalidLines && !totals.discountTooHigh && !negativeDiscount && !createMutation.isPending;

  const handlePlaceOrder = () => {
    if (!canPlace) return;
    createMutation.mutate({
      customerId: selectedCustomer?.id || null,
      items: lines.map((l) => ({ productId: l.productId, qty: l.qty })),
      discount: discount === '' ? 0 : Math.max(0, Number(discount) || 0),
    });
  };

  return (
    <div>
      <PageHeader
        title={isHindi ? 'ऑर्डर बनाएं' : 'Create Order'}
        subtitle={isHindi ? 'सामान चुनें और लाइव कुल राशि देखें' : 'Select products and review live totals'}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left: Customer + Products + Lines */}
        <div className="space-y-6 lg:col-span-2">
          {/* Customer Picker */}
          <div className="card p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{isHindi ? 'ग्राहक' : 'Customer'}</h2>
              {can(user?.role, 'customer:write') && (
                <button
                  type="button"
                  onClick={() => setQuickCustomerOpen(true)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-500"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  {isHindi ? 'नया ग्राहक' : 'New customer'}
                </button>
              )}
            </div>

            <div className="relative">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={
                    customerDropdownOpen
                      ? customerSearch
                      : selectedCustomer
                      ? `${selectedCustomer.name}${selectedCustomer.phone ? ` (${selectedCustomer.phone})` : ''}`
                      : (isHindi ? 'वॉक-इन ग्राहक' : 'Walk-in customer')
                  }
                  onFocus={() => {
                    setCustomerDropdownOpen(true);
                    setCustomerSearch('');
                  }}
                  onChange={(e) => {
                    setCustomerDropdownOpen(true);
                    setCustomerSearch(e.target.value);
                  }}
                  placeholder={isHindi ? 'ग्राहक खोजें...' : 'Search customers...'}
                  className="input"
                />
                {selectedCustomer && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCustomer(null);
                      setCustomerDropdownOpen(false);
                    }}
                    className="btn-secondary shrink-0 px-3 py-2 text-xs"
                  >
                    {isHindi ? 'वॉक-इन' : 'Walk-in'}
                  </button>
                )}
              </div>

              {customerDropdownOpen && (
                <div className="absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-1 shadow-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCustomer(null);
                      setCustomerDropdownOpen(false);
                    }}
                    className="flex w-full items-center justify-between px-3.5 py-2 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <span className="font-medium text-slate-900 dark:text-slate-100">{isHindi ? 'वॉक-इन ग्राहक' : 'Walk-in customer'}</span>
                    <span className="text-xs text-slate-400 dark:text-slate-500">{isHindi ? 'डिफ़ॉल्ट' : 'Default'}</span>
                  </button>
                  {(customersData?.items || []).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSelectedCustomer(c);
                        setCustomerDropdownOpen(false);
                      }}
                      className="flex w-full items-center justify-between px-3.5 py-2 text-left text-sm hover:bg-indigo-50 dark:hover:bg-indigo-500/15"
                    >
                      <span className="font-medium text-slate-900 dark:text-slate-100">{c.name}</span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">{c.phone || c.email || ''}</span>
                    </button>
                  ))}
                  {customersData && (customersData.items || []).length === 0 && (
                    <p className="px-3.5 py-2 text-xs text-slate-400 dark:text-slate-500">
                      {debouncedCustomerSearch ? 'No matching customers found.' : 'No saved customers yet.'}
                    </p>
                  )}
                  <div className="border-t border-slate-100 dark:border-slate-800 px-3.5 py-1.5 text-right">
                    <button
                      type="button"
                      onClick={() => setCustomerDropdownOpen(false)}
                      className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300"
                    >
                      Close
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Product Picker */}
          <div className="card p-5">
            <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">{isHindi ? 'सामान जोड़ें' : 'Add products'}</h2>
            <div className="relative mb-3">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
              <input
                type="text"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder={isHindi ? 'नाम या SKU से सामान खोजें...' : 'Search products by name or SKU...'}
                className="input pl-9"
              />
            </div>

            {(productsData?.items || []).length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 px-4 py-8 text-center">
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {debouncedProductSearch
                    ? (isHindi ? 'कोई मेल खाने वाला सक्रिय सामान नहीं मिला।' : 'No matching active products found.')
                    : (isHindi ? 'अभी कोई सक्रिय सामान नहीं है। ऑर्डर देने से पहले सामान जोड़ें।' : 'No active products yet. Add a product before placing an order.')}
                </p>
                {!debouncedProductSearch && can(user?.role, 'product:write') && (
                  <Link to="/products/new" className="btn-secondary mt-3 inline-flex text-xs">
                    <Plus className="h-3.5 w-3.5" />
                    {isHindi ? 'सामान जोड़ें' : 'Add product'}
                  </Link>
                )}
              </div>
            ) : (
              <>
                {(productsData.items || []).every((p) => p.on_hand <= 0) && (
                  <p className="mb-2.5 rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/15 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                    All matching products currently have 0 stock. Adjust stock in Inventory before creating an order.
                  </p>
                )}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {(productsData.items || []).map((p) => {
                    const out = p.on_hand <= 0;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        disabled={out}
                        onClick={() => addProduct(p)}
                        className={`flex items-center justify-between rounded-lg border p-3 text-left transition ${
                          out
                            ? 'cursor-not-allowed border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 opacity-60'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-indigo-300 dark:hover:border-indigo-500/30 hover:bg-indigo-50/40 dark:hover:bg-indigo-500/15'
                        }`}
                      >
                        <div className="min-w-0 pr-2">
                          <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">{p.name}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {p.sku} · {formatMoney(p.sell_price)}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          {out ? (
                            <span className="rounded bg-red-100 dark:bg-red-500/15 px-2 py-0.5 text-xs font-medium text-red-700 dark:text-red-300">
                              Out of stock
                            </span>
                          ) : (
                            <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                              {p.on_hand} {p.unit}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Order Items Table */}
          <div className="card overflow-hidden">
            <div className="border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isHindi ? `ऑर्डर आइटम (${lines.length})` : `Order items (${lines.length})`}
              </h2>
            </div>

            {lines.length === 0 ? (
              <div className="px-5 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                {isHindi ? 'आइटम जोड़ने के लिए ऊपर सामान खोजें और चुनें' : 'Search and select products above to add items'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-left text-sm">
                  <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3">{isHindi ? 'सामान' : 'Product'}</th>
                      <th className="px-4 py-3">{isHindi ? 'इकाई दाम' : 'Unit price'}</th>
                      <th className="px-4 py-3">{isHindi ? 'मात्रा' : 'Qty'}</th>
                      <th className="px-4 py-3">{isHindi ? 'टैक्स %' : 'Tax %'}</th>
                      <th className="px-4 py-3">{isHindi ? 'कुल' : 'Line total'}</th>
                      <th className="px-4 py-3" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-900">
                    {lines.map((l) => (
                      <tr key={l.productId}>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900 dark:text-slate-100">{l.name}</p>
                          <p className="text-xs text-slate-400 dark:text-slate-500">
                            {l.sku} · Max {l.available}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-slate-700 dark:text-slate-300">
                          {formatMoney(l.unitPrice)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label="Decrease qty"
                              onClick={() => updateLineQty(l.productId, l.qty - 1)}
                              disabled={l.qty <= 1}
                              className="rounded border border-slate-300 dark:border-slate-700 p-1 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <input
                              type="number"
                              min={1}
                              max={l.available}
                              value={l.qty}
                              onChange={(e) => updateLineQty(l.productId, e.target.value)}
                              className="input w-16 px-2 py-1 text-center"
                            />
                            <button
                              type="button"
                              aria-label="Increase qty"
                              onClick={() => updateLineQty(l.productId, l.qty + 1)}
                              disabled={l.qty >= l.available}
                              className="rounded border border-slate-300 dark:border-slate-700 p-1 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          {l.warning && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{l.warning}</p>}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-slate-700 dark:text-slate-300">{l.taxPct}%</td>
                        <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                          {formatMoney(l.unitPrice * l.qty)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            aria-label="Remove item"
                            onClick={() => removeLine(l.productId)}
                            className="rounded p-1 text-slate-400 dark:text-slate-500 hover:bg-red-50 dark:hover:bg-red-500/15 hover:text-red-600 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Right: Sticky Summary Card */}
        <div className="lg:col-span-1">
          <div className="card sticky top-20 p-5">
            <h2 className="mb-4 text-base font-semibold text-slate-900 dark:text-slate-100">{isHindi ? 'ऑर्डर सारांश' : 'Order Summary'}</h2>

            <dl className="space-y-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-slate-500 dark:text-slate-400">{isHindi ? 'ग्राहक' : 'Customer'}</dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100">
                  {selectedCustomer ? selectedCustomer.name : (isHindi ? 'वॉक-इन' : 'Walk-in')}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500 dark:text-slate-400">{isHindi ? 'उप-कुल' : 'Subtotal'}</dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100">{formatMoney(totals.subtotal)}</dd>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="order-discount" className="text-slate-500 dark:text-slate-400">
                    {isHindi ? 'छूट (₹)' : 'Discount (₹)'}
                  </label>
                  <input
                    id="order-discount"
                    type="number"
                    min="0"
                    step="0.01"
                    value={discount}
                    onChange={(e) => setDiscount(e.target.value)}
                    className={`input w-28 text-right ${totals.discountTooHigh ? 'input-error' : ''}`}
                  />
                </div>
                {negativeDiscount && (
                  <p className="mt-1 text-right text-xs text-red-600 dark:text-red-400">
                    {isHindi ? 'छूट ऋणात्मक नहीं हो सकती' : 'Discount cannot be negative'}
                  </p>
                )}
                {totals.discountTooHigh && !negativeDiscount && (
                  <p className="mt-1 text-right text-xs text-red-600 dark:text-red-400">
                    {isHindi ? 'छूट उप-कुल से अधिक नहीं हो सकती' : 'Discount cannot exceed subtotal'}
                  </p>
                )}
              </div>

              <div className="flex justify-between">
                <dt className="text-slate-500 dark:text-slate-400">{isHindi ? 'टैक्स (GST)' : 'Tax'}</dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100">{formatMoney(totals.tax)}</dd>
              </div>

              <div className="flex items-baseline justify-between border-t border-slate-200 dark:border-slate-800 pt-3">
                <dt className="text-base font-semibold text-slate-900 dark:text-slate-100">{isHindi ? 'कुल राशि' : 'Grand total'}</dt>
                <dd className="text-2xl font-bold text-slate-900 dark:text-slate-100">{formatMoney(totals.total)}</dd>
              </div>
            </dl>

            <p className="mt-3 text-xs text-slate-400 dark:text-slate-500">
              {isHindi ? 'अंतिम कुल राशि सर्वर पर सत्यापित और गणना की जाती है।' : 'Final totals are verified and calculated on the server.'}
            </p>

            <button
              type="button"
              disabled={!canPlace}
              onClick={handlePlaceOrder}
              className="btn-primary mt-5 w-full py-2.5"
            >
              {createMutation.isPending ? (isHindi ? 'ऑर्डर लग रहा है...' : 'Placing...') : (isHindi ? 'ऑर्डर दें' : 'Place order')}
            </button>
          </div>
        </div>
      </div>

      <CustomerFormModal
        open={quickCustomerOpen}
        onClose={() => setQuickCustomerOpen(false)}
        onSuccess={(saved) => setSelectedCustomer(saved)}
      />
    </div>
  );
}
