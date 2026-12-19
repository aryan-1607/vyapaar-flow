import { useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Printer } from 'lucide-react';
import { ordersApi } from '../../api/endpoints';
import { formatDate, formatMoney, toNumber } from '../../utils/format';
import { getErrorMessage } from '../../utils/errors';
import { Spinner } from '../../components/Spinner';
import { StatusBadge } from '../../components/StatusBadge';

export function Invoice() {
  const { id } = useParams();

  const { data: invoice, isLoading, error } = useQuery({
    queryKey: ['invoice', id],
    queryFn: () => ordersApi.invoice(id),
  });

  useEffect(() => {
    document.title = invoice ? `Invoice ${invoice.invoiceNo} — VyaparFlow` : 'Invoice — VyaparFlow';
  }, [invoice]);

  if (isLoading) {
    return (
      <div className="flex justify-center py-16">
        <Spinner size="lg" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="card border-red-200 bg-red-50 p-6 text-sm text-red-700">
        {getErrorMessage(error)}
      </div>
    );
  }

  const { company, customer, items, taxBreakup, currency } = invoice;
  const companyAddress = [
    company.addressLine1,
    company.addressLine2,
    [company.city, company.state, company.postalCode].filter(Boolean).join(', '),
    company.country,
  ].filter(Boolean);

  return (
    <div className="mx-auto max-w-4xl">
      {/* Toolbar (hidden when printing) */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link to={`/orders/${id}`} className="btn-secondary">
          <ArrowLeft className="h-4 w-4" />
          Back to order
        </Link>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => window.print()} className="btn-primary">
            <Printer className="h-4 w-4" />
            Print / Save PDF
          </button>
        </div>
      </div>

      {/* Printable Invoice Sheet */}
      <div className="card relative overflow-hidden p-8 shadow-sm print:border-0 print:p-6 print:shadow-none">
        {invoice.watermark && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
          >
            <span className="-rotate-30 select-none text-7xl font-black tracking-widest text-red-500/12 sm:text-8xl">
              {invoice.watermark}
            </span>
          </div>
        )}

        <div className="relative z-10">
          {/* Header */}
          <div className="flex flex-wrap items-start justify-between gap-6 border-b border-slate-200 pb-6">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-indigo-600">Tax Invoice</p>
              <h1 className="mt-1 text-2xl font-bold text-slate-900">{company.name}</h1>
              {company.legalName && company.legalName !== company.name && (
                <p className="text-sm font-medium text-slate-600">{company.legalName}</p>
              )}
              {companyAddress.length > 0 && (
                <div className="mt-2 space-y-0.5 text-xs text-slate-500">
                  {companyAddress.map((line, idx) => (
                    <p key={idx}>{line}</p>
                  ))}
                </div>
              )}
              {company.taxId && (
                <p className="mt-1 text-xs font-medium text-slate-600">Tax ID / GSTIN: {company.taxId}</p>
              )}
              {company.website && <p className="text-xs text-slate-500">{company.website}</p>}
            </div>

            <div className="text-left sm:text-right">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Invoice Number</p>
              <p className="text-xl font-bold text-slate-900">{invoice.invoiceNo}</p>
              <p className="mt-2 text-xs text-slate-500">
                <span className="font-medium text-slate-700">Issue Date:</span> {formatDate(invoice.issuedAt)}
              </p>
              <div className="mt-2 flex flex-wrap gap-2 sm:justify-end">
                <StatusBadge value={invoice.status} />
                {invoice.paymentStatus && <StatusBadge value={invoice.paymentStatus} />}
              </div>
            </div>
          </div>

          {/* Bill To / Ship To */}
          <div className="grid grid-cols-1 gap-6 border-b border-slate-200 py-6 sm:grid-cols-2">
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Bill To</h2>
              <p className="mt-1 text-sm font-semibold text-slate-900">{customer.name}</p>
              {customer.billingAddress && (
                <p className="mt-1 whitespace-pre-line text-xs text-slate-600">{customer.billingAddress}</p>
              )}
              {customer.email && <p className="mt-1 text-xs text-slate-500">{customer.email}</p>}
              {customer.phone && <p className="text-xs text-slate-500">{customer.phone}</p>}
              {customer.taxId && (
                <p className="mt-1 text-xs font-medium text-slate-600">Tax ID: {customer.taxId}</p>
              )}
            </div>

            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Ship To</h2>
              <p className="mt-1 text-sm font-semibold text-slate-900">{customer.name}</p>
              {customer.shippingAddress ? (
                <p className="mt-1 whitespace-pre-line text-xs text-slate-600">{customer.shippingAddress}</p>
              ) : customer.billingAddress ? (
                <p className="mt-1 whitespace-pre-line text-xs text-slate-600">{customer.billingAddress}</p>
              ) : (
                <p className="mt-1 text-xs text-slate-400">Same as billing / Walk-in pickup</p>
              )}
            </div>
          </div>

          {/* Items Table */}
          <div className="mt-6 overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-2.5">#</th>
                  <th className="px-3 py-2.5">SKU</th>
                  <th className="px-3 py-2.5">Item</th>
                  <th className="px-3 py-2.5 text-right">Qty</th>
                  <th className="px-3 py-2.5 text-right">Unit Price</th>
                  <th className="px-3 py-2.5 text-right">Tax %</th>
                  <th className="px-3 py-2.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(items || []).map((it, idx) => (
                  <tr key={it.id} className="break-inside-avoid">
                    <td className="px-3 py-2.5 text-xs text-slate-400">{idx + 1}</td>
                    <td className="px-3 py-2.5 text-xs font-mono text-slate-500">{it.sku}</td>
                    <td className="px-3 py-2.5 font-medium text-slate-900">{it.name}</td>
                    <td className="px-3 py-2.5 text-right text-slate-700">{it.qty}</td>
                    <td className="px-3 py-2.5 text-right text-slate-700">
                      {formatMoney(it.unit_price, currency)}
                    </td>
                    <td className="px-3 py-2.5 text-right text-slate-700">{toNumber(it.tax_pct)}%</td>
                    <td className="px-3 py-2.5 text-right font-medium text-slate-900">
                      {formatMoney(it.line_total, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Totals & Tax Breakup */}
          <div className="mt-6 grid grid-cols-1 gap-6 border-t border-slate-200 pt-6 sm:grid-cols-2">
            <div>
              {taxBreakup?.length > 0 && (
                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                    Tax Summary
                  </h3>
                  <table className="w-full text-xs">
                    <thead className="border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="py-1 text-left">Rate</th>
                        <th className="py-1 text-right">Taxable</th>
                        <th className="py-1 text-right">Tax</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {taxBreakup.map((b) => (
                        <tr key={b.rate}>
                          <td className="py-1 text-slate-700">{b.rate}%</td>
                          <td className="py-1 text-right text-slate-700">
                            {formatMoney(b.taxableAmount, currency)}
                          </td>
                          <td className="py-1 text-right font-medium text-slate-900">
                            {formatMoney(b.taxAmount, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {invoice.amountInWords && (
                <div className="mt-4 rounded-lg bg-slate-50 p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    Amount in Words
                  </p>
                  <p className="mt-0.5 text-xs font-medium text-slate-800">{invoice.amountInWords}</p>
                </div>
              )}
            </div>

            <div className="sm:ml-auto sm:w-72">
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <dt className="text-slate-500">Subtotal</dt>
                  <dd className="font-medium text-slate-900">{formatMoney(invoice.subtotal, currency)}</dd>
                </div>
                {invoice.discount > 0 && (
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Discount</dt>
                    <dd className="font-medium text-slate-900">- {formatMoney(invoice.discount, currency)}</dd>
                  </div>
                )}
                <div className="flex justify-between">
                  <dt className="text-slate-500">Total Tax</dt>
                  <dd className="font-medium text-slate-900">{formatMoney(invoice.tax, currency)}</dd>
                </div>
                <div className="flex items-baseline justify-between border-t border-slate-300 pt-3">
                  <dt className="text-base font-bold text-slate-900">Grand Total</dt>
                  <dd className="text-xl font-bold text-indigo-700">
                    {formatMoney(invoice.total, currency)}
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          {/* Footer */}
          <div className="mt-10 border-t border-slate-200 pt-4 text-center text-xs text-slate-400">
            <p>This is a computer-generated invoice from {company.name}.</p>
            <p className="mt-0.5">Thank you for your business!</p>
          </div>
        </div>
      </div>
    </div>
  );
}
