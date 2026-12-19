const BADGE_STYLES = {
  // Order statuses
  CONFIRMED: 'bg-blue-50 text-blue-700 ring-blue-600/20',
  PROCESSING: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  SHIPPED: 'bg-purple-50 text-purple-700 ring-purple-600/20',
  DELIVERED: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  CANCELLED: 'bg-red-50 text-red-700 ring-red-600/20',
  RETURNED: 'bg-slate-100 text-slate-700 ring-slate-500/20',
  DRAFT: 'bg-slate-100 text-slate-600 ring-slate-500/20',

  // Product statuses
  active: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  archived: 'bg-slate-100 text-slate-600 ring-slate-500/20',

  // Stock statuses
  in: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  low: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  out: 'bg-red-50 text-red-700 ring-red-600/20',

  // Roles
  owner: 'bg-indigo-50 text-indigo-700 ring-indigo-600/20',
  admin: 'bg-purple-50 text-purple-700 ring-purple-600/20',
  manager: 'bg-blue-50 text-blue-700 ring-blue-600/20',
  staff: 'bg-slate-100 text-slate-700 ring-slate-500/20',
  viewer: 'bg-slate-100 text-slate-500 ring-slate-400/20',

  // Movement types
  PURCHASE_IN: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  SALE_OUT: 'bg-blue-50 text-blue-700 ring-blue-600/20',
  ADJUSTMENT: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  RETURN_IN: 'bg-purple-50 text-purple-700 ring-purple-600/20',
  RETURN_OUT: 'bg-slate-100 text-slate-700 ring-slate-500/20',
  DAMAGE: 'bg-red-50 text-red-700 ring-red-600/20',
};

const DEFAULT_LABELS = {
  in: 'In stock',
  low: 'Low stock',
  out: 'Out of stock',
};

export const ORDER_STATUS_HEX = {
  CONFIRMED: '#3b82f6',
  PROCESSING: '#f59e0b',
  SHIPPED: '#a855f7',
  DELIVERED: '#10b981',
  CANCELLED: '#ef4444',
  RETURNED: '#64748b',
  DRAFT: '#94a3b8',
};

export function StatusBadge({ value, label }) {
  const style = BADGE_STYLES[value] || 'bg-slate-100 text-slate-700 ring-slate-500/20';
  const text = label ?? DEFAULT_LABELS[value] ?? String(value || '-');

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${style}`}
    >
      {text}
    </span>
  );
}
