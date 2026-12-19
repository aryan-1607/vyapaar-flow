import { format, isValid } from 'date-fns';

export function toNumber(value) {
  if (value === null || value === undefined || value === '') return 0;
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

const formatterCache = new Map();

function getMoneyFormatter(currency = 'INR') {
  const code = currency || 'INR';
  if (!formatterCache.has(code)) {
    try {
      const locale = code === 'INR' ? 'en-IN' : 'en-US';
      formatterCache.set(
        code,
        new Intl.NumberFormat(locale, {
          style: 'currency',
          currency: code,
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })
      );
    } catch {
      return getMoneyFormatter('INR');
    }
  }
  return formatterCache.get(code);
}

const CURRENCY_SYMBOLS = {
  INR: '₹',
  USD: '$',
  EUR: '€',
  GBP: '£',
  AED: 'AED ',
  SGD: 'S$',
  AUD: 'A$',
  CAD: 'C$',
};

export function formatMoney(value, currency = 'INR') {
  return getMoneyFormatter(currency).format(toNumber(value));
}

export function formatShortMoney(value, currency = 'INR') {
  const n = toNumber(value);
  const sym = CURRENCY_SYMBOLS[currency] || '₹';
  if (currency === 'INR') {
    if (Math.abs(n) >= 100000) return `${sym}${(n / 100000).toFixed(1)}L`;
    if (Math.abs(n) >= 1000) return `${sym}${(n / 1000).toFixed(1)}K`;
    return `${sym}${n}`;
  }
  if (Math.abs(n) >= 1000000) return `${sym}${(n / 1000000).toFixed(1)}M`;
  if (Math.abs(n) >= 1000) return `${sym}${(n / 1000).toFixed(1)}K`;
  return `${sym}${n}`;
}

export function formatDate(value) {
  if (!value) return '-';
  const d = new Date(value);
  if (!isValid(d)) return '-';
  return format(d, 'dd MMM yyyy');
}

export function formatDateTime(value) {
  if (!value) return '-';
  const d = new Date(value);
  if (!isValid(d)) return '-';
  return format(d, 'dd MMM yyyy, hh:mm a');
}

export function getStockStatus(onHand, reorderLevel) {
  const stock = toNumber(onHand);
  const reorder = toNumber(reorderLevel);
  if (stock <= 0) return 'out';
  if (stock <= reorder) return 'low';
  return 'in';
}
