import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  FileText,
  Package,
  Plus,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { aiApi, customersApi, productsApi } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { useI18n } from '../../i18n/I18nContext';
import { formatDateTime, formatMoney } from '../../utils/format';
import { getErrorMessage } from '../../utils/errors';
import { PageHeader } from '../../components/PageHeader';
import { Spinner } from '../../components/Spinner';
import { ConfirmDialog } from '../../components/ConfirmDialog';

const MAX_BYTES = 5 * 1024 * 1024;

const STATUS_STYLE = {
  extracted: 'bg-amber-50 text-amber-700 ring-amber-600/20 dark:bg-amber-500/15 dark:text-amber-300',
  confirmed: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-500/15 dark:text-emerald-300',
  discarded: 'bg-slate-100 text-slate-600 ring-slate-500/20 dark:bg-slate-800 dark:text-slate-300',
  failed: 'bg-red-50 text-red-700 ring-red-600/20 dark:bg-red-500/15 dark:text-red-300',
};

const DOC_TYPE_LABEL = {
  purchase_bill: 'Purchase bill',
  sales_invoice: 'Sales invoice',
  other: 'Other document',
};

const ACTION_META = {
  receive_stock: {
    label: 'Receive stock',
    title: 'Receive stock into inventory?',
    description:
      'This will add the reviewed quantities to your product stock as PURCHASE_IN movements. Stock is updated only after you confirm.',
  },
  create_order: {
    label: 'Create order',
    title: 'Create an order from this invoice?',
    description:
      'This will create a confirmed order using your catalog prices, deduct stock and generate an order number. You can review the order afterwards.',
  },
  save_only: {
    label: 'Save without changes',
    title: 'Save this reviewed document?',
    description: 'The reviewed draft is saved for your records. Stock and orders are not changed.',
  },
};

function round2(v) {
  return Math.round((Number(v) || 0) * 100) / 100;
}

function blankDraft() {
  return {
    docType: 'other',
    invoiceNo: '',
    date: '',
    supplier: '',
    customer: '',
    customerId: '',
    gstin: '',
    notes: '',
    lineItems: [],
    totals: { discount: 0, tax: 0 },
  };
}

function draftFromExtracted(doc) {
  const ex = doc?.extracted || {};
  return {
    docType: ex.docType || 'other',
    invoiceNo: ex.invoiceNo || '',
    date: ex.date || '',
    supplier: ex.supplier || '',
    customer: ex.customer || '',
    customerId: ex.customerId || ex.customerMatch?.id || '',
    gstin: ex.gstin || '',
    notes: ex.notes || '',
    lineItems: (ex.lineItems || []).map((it) => ({
      name: it.name || '',
      sku: it.sku || null,
      productId: it.productId || '',
      qty: it.qty ?? 1,
      unitPrice: it.unitPrice ?? 0,
      taxPct: it.taxPct ?? 0,
    })),
    totals: { discount: ex.totals?.discount ?? 0, tax: ex.totals?.tax ?? 0 },
  };
}

export function AiDocuments() {
  const { user } = useAuth();
  const { isHindi } = useI18n();
  const qc = useQueryClient();
  const currency = user?.organization?.currency || 'INR';
  const fileRef = useRef(null);

  const [sourceTab, setSourceTab] = useState('paste');
  const [text, setText] = useState('');
  const [filename, setFilename] = useState('bill.txt');
  const [file, setFile] = useState(null);
  const [extracting, setExtracting] = useState(false);
  const [selectedId, setSelectedId] = useState('');
  const [draft, setDraft] = useState(blankDraft());
  const [productSearch, setProductSearch] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [pendingAction, setPendingAction] = useState(null);
  const [acting, setActing] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);

  useEffect(() => {
    document.title = 'AI Documents - VyaparFlow';
  }, []);

  const docsQuery = useQuery({ queryKey: ['ai-documents'], queryFn: aiApi.documents });
  const docs = docsQuery.data || [];

  const docQuery = useQuery({
    queryKey: ['ai-document', selectedId],
    queryFn: () => aiApi.document(selectedId),
    enabled: Boolean(selectedId),
  });

  const productsQuery = useQuery({
    queryKey: ['ai-doc-products', productSearch],
    queryFn: () => productsApi.list({ status: 'active', limit: 100, search: productSearch }),
  });
  const products = productsQuery.data?.items || (Array.isArray(productsQuery.data) ? productsQuery.data : []) || [];

  const customersQuery = useQuery({
    queryKey: ['ai-doc-customers', customerSearch],
    queryFn: () => customersApi.list({ limit: 20, search: customerSearch }),
  });
  const customers = customersQuery.data?.items || (Array.isArray(customersQuery.data) ? customersQuery.data : []) || [];

  useEffect(() => {
    if (docQuery.data && docQuery.data.id === selectedId) {
      setDraft(draftFromExtracted(docQuery.data));
    }
  }, [docQuery.data, selectedId]);

  const selectedDoc = docQuery.data && docQuery.data.id === selectedId ? docQuery.data : null;
  const editable = selectedDoc?.status === 'extracted';

  const subtotal = useMemo(
    () => round2((draft.lineItems || []).reduce((sum, it) => sum + (Number(it.qty) || 0) * (Number(it.unitPrice) || 0), 0)),
    [draft.lineItems]
  );
  const discount = Math.max(0, Number(draft.totals?.discount) || 0);
  const tax = Math.max(0, Number(draft.totals?.tax) || 0);
  const total = round2(subtotal - discount + tax);
  const unmappedCount = (draft.lineItems || []).filter((it) => !it.productId).length;

  const refreshDocs = () => qc.invalidateQueries({ queryKey: ['ai-documents'] });

  const selectDoc = (id) => {
    setSelectedId(id);
    setPendingAction(null);
  };

  const runExtract = async (payload) => {
    setExtracting(true);
    try {
      const doc = await aiApi.extractDocument(payload);
      toast.success('Document extracted. Review the details before confirming.');
      await refreshDocs();
      setSelectedId(doc.id);
      setDraft(draftFromExtracted(doc));
      qc.setQueryData(['ai-document', doc.id], doc);
      setText('');
      setFile(null);
      if (fileRef.current) fileRef.current.value = '';
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setExtracting(false);
    }
  };

  const handleExtractText = () => {
    if (text.trim().length < 5) {
      toast.error('Paste the bill text first.');
      return;
    }
    runExtract({ filename: filename.trim() || 'bill.txt', mimeType: 'text/plain', text: text.trim() });
  };

  const handleExtractFile = () => {
    if (!file) {
      toast.error('Choose an image, PDF or text/CSV file first.');
      return;
    }
    if (file.size > MAX_BYTES) {
      toast.error('File is too large. Maximum size is 5 MB.');
      return;
    }
    const isText = file.type === 'text/plain' || file.type === 'text/csv' || /\.(txt|csv)$/i.test(file.name);
    if (isText) {
      const reader = new FileReader();
      reader.onload = () => {
        runExtract({ filename: file.name, mimeType: file.type || 'text/plain', text: String(reader.result || '').slice(0, 20000) });
      };
      reader.onerror = () => toast.error('Could not read the file.');
      reader.readAsText(file);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.replace(/^data:[^;]+;base64,/i, '');
      runExtract({ filename: file.name, mimeType: file.type, dataBase64: base64 });
    };
    reader.onerror = () => toast.error('Could not read the file.');
    reader.readAsDataURL(file);
  };

  const updateLine = (idx, patch) => {
    setDraft((prev) => ({
      ...prev,
      lineItems: prev.lineItems.map((it, i) => (i === idx ? { ...it, ...patch } : it)),
    }));
  };

  const removeLine = (idx) => {
    setDraft((prev) => ({ ...prev, lineItems: prev.lineItems.filter((_, i) => i !== idx) }));
  };

  const addLine = () => {
    setDraft((prev) => ({
      ...prev,
      lineItems: [...prev.lineItems, { name: '', sku: null, productId: '', qty: 1, unitPrice: 0, taxPct: 0 }],
    }));
  };

  const buildReviewed = () => ({
    docType: draft.docType,
    invoiceNo: draft.invoiceNo || null,
    date: draft.date || null,
    supplier: draft.supplier || null,
    customer: draft.customer || null,
    customerId: draft.customerId || null,
    gstin: draft.gstin || null,
    notes: draft.notes || null,
    lineItems: (draft.lineItems || []).map((it) => ({
      name: it.name || '',
      sku: it.sku || null,
      productId: it.productId || null,
      qty: Number(it.qty) || 0,
      unitPrice: Number(it.unitPrice) || 0,
      taxPct: Number(it.taxPct) || 0,
    })),
    totals: { subtotal, discount, tax, total },
  });

  const requestAction = (action) => {
    if (!selectedDoc) return;
    if (action !== 'save_only') {
      if (!draft.lineItems.length) {
        toast.error('Add at least one line item.');
        return;
      }
      if (unmappedCount > 0) {
        toast.error(`Map all lines to a catalog product first (${unmappedCount} unmapped).`);
        return;
      }
      const badQty = draft.lineItems.find((it) => !Number.isInteger(Number(it.qty)) || Number(it.qty) <= 0);
      if (badQty) {
        toast.error('Every line needs a whole-number quantity greater than 0.');
        return;
      }
      if (action === 'create_order' && !draft.customerId) {
        toast.error('Select the customer for this sales invoice before creating the order.');
        return;
      }
    }
    setPendingAction(action);
  };

  const executeAction = async () => {
    if (!selectedDoc || !pendingAction) return;
    setActing(true);
    try {
      const updated = await aiApi.confirmDocument(selectedDoc.id, {
        action: pendingAction,
        reviewed: buildReviewed(),
      });
      qc.setQueryData(['ai-document', updated.id], updated);
      setDraft(draftFromExtracted(updated));
      setPendingAction(null);
      await refreshDocs();
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: ['orders'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      if (pendingAction === 'receive_stock') {
        toast.success('Stock received and recorded in inventory.');
      } else if (pendingAction === 'create_order') {
        toast.success(`Order ${updated.reviewResult?.orderNo || ''} created.`);
      } else {
        toast.success('Document saved.');
      }
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setActing(false);
    }
  };

  const executeDiscard = async () => {
    if (!selectedDoc) return;
    setActing(true);
    try {
      const updated = await aiApi.discardDocument(selectedDoc.id, {});
      qc.setQueryData(['ai-document', updated.id], updated);
      await refreshDocs();
      setDiscardOpen(false);
      toast.success('Document discarded. Nothing was changed.');
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setActing(false);
    }
  };

  const actionMeta = pendingAction ? ACTION_META[pendingAction] : null;
  const result = selectedDoc?.reviewResult;

  return (
    <div className="space-y-6">
      <PageHeader
        title={isHindi ? 'AI दस्तावेज़' : 'AI Documents'}
        subtitle={
          isHindi
            ? 'खरीद बिल और बिक्री चालान निकालें, हर फ़ील्ड की जांच करें, फिर स्टॉक अपडेट करने या ऑर्डर बनाने के लिए पुष्टि करें'
            : 'Extract purchase bills and sales invoices, review every field, then confirm to update stock or create an order'
        }
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
        {/* Extract panel */}
        <div className="space-y-5 xl:col-span-2">
          <div className="card p-5">
            <div className="mb-3 flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {isHindi ? 'बिल या चालान जोड़ें' : 'Add a bill or invoice'}
              </h2>
            </div>

            <div className="mb-4 inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-800 dark:bg-slate-800/50">
              {[
                ['paste', isHindi ? 'टेक्स्ट पेस्ट करें' : 'Paste text', ClipboardPaste],
                ['upload', isHindi ? 'फ़ाइल अपलोड करें' : 'Upload file', Upload],
              ].map(([key, label, Icon]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSourceTab(key)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                    sourceTab === key
                      ? 'bg-indigo-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              ))}
            </div>

            {sourceTab === 'paste' ? (
              <div className="space-y-3">
                <div>
                  <label className="label" htmlFor="doc-filename">
                    {isHindi ? 'फ़ाइल का नाम (आपके रिकॉर्ड के लिए)' : 'File name (for your records)'}
                  </label>
                  <input
                    id="doc-filename"
                    value={filename}
                    onChange={(e) => setFilename(e.target.value)}
                    className="input"
                    placeholder="sharma-bill.txt"
                  />
                </div>
                <div>
                  <label className="label" htmlFor="doc-text">
                    {isHindi ? 'बिल टेक्स्ट' : 'Bill text'}
                  </label>
                  <textarea
                    id="doc-text"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    rows={9}
                    className="input font-mono text-xs"
                    placeholder={'Supplier: Sharma Traders\nInvoice No: PINV-2026-014\nDate: 24/12/2026\n\nBasmati Rice 5kg  RICE-001  2  100.00  200.00\nGrand Total: 200.00'}
                  />
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {isHindi
                      ? 'बिल, CSV या टैब से अलग की गई तालिका की पंक्तियाँ पेस्ट करें। पार्सिंग आपके सर्वर पर होती है।'
                      : 'Paste rows from a bill, CSV or tab-separated table. Parsing happens on your server with a deterministic parser.'}
                  </p>
                </div>
                <button type="button" onClick={handleExtractText} disabled={extracting} className="btn-primary w-full justify-center">
                  {extracting
                    ? (isHindi ? 'निकाला जा रहा है…' : 'Extracting…')
                    : (isHindi ? 'समीक्षा के लिए विवरण निकालें' : 'Extract details for review')}
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="label" htmlFor="doc-file">Bill photo / PDF / text file (max 5 MB)</label>
                  <input
                    id="doc-file"
                    ref={fileRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,text/plain,text/csv,.txt,.csv"
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                    className="block w-full cursor-pointer rounded-lg border border-slate-300 bg-white text-xs text-slate-600 file:mr-3 file:cursor-pointer file:rounded-l-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-slate-700 hover:file:bg-slate-200 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:file:bg-slate-800 dark:file:text-slate-200"
                  />
                </div>
                {file && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {file.name} · {(file.size / 1024).toFixed(0)} KB · {file.type || 'unknown type'}
                  </p>
                )}
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-600 dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-400">
                  Images and PDFs are sent to the configured vision model only when one is set up on this workspace. The file itself is
                  never stored — only the structured draft below. For text and CSV files, the deterministic parser is used.
                </div>
                <button type="button" onClick={handleExtractFile} disabled={extracting} className="btn-primary w-full justify-center">
                  {extracting ? 'Extracting…' : 'Upload and extract'}
                </button>
              </div>
            )}
          </div>

          <div className="card overflow-hidden">
            <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isHindi ? 'हाल के दस्तावेज़' : 'Recent documents'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isHindi
                  ? 'केवल आप अपने अपलोड किए गए ड्राफ़्ट और उनकी समीक्षा स्थिति देख सकते हैं'
                  : 'Only you can see your uploaded drafts and their review status'}
              </p>
            </div>
            {docsQuery.isLoading ? (
              <div className="flex justify-center py-8"><Spinner size="md" /></div>
            ) : !docs.length ? (
              <div className="px-5 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                {isHindi
                  ? 'अभी कोई दस्तावेज़ नहीं है। शुरू करने के लिए बाईं ओर एक बिल जोड़ें।'
                  : 'No documents yet. Add a bill on the left to get started.'}
              </div>
            ) : (
              <ul className="max-h-[28rem] divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
                {docs.map((d) => (
                  <li key={d.id}>
                    <button
                      type="button"
                      onClick={() => selectDoc(d.id)}
                      className={`flex w-full items-center gap-3 px-5 py-3 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/50 ${
                        selectedId === d.id ? 'bg-indigo-50/60 dark:bg-indigo-500/10' : ''
                      }`}
                    >
                      <FileText className="h-4 w-4 shrink-0 text-slate-400" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-slate-800 dark:text-slate-200">{d.filename}</span>
                        <span className="block text-[11px] text-slate-400 dark:text-slate-500">
                          {formatDateTime(d.createdAt)} · {d.source === 'vision' ? 'vision' : 'text parser'}
                        </span>
                      </span>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${STATUS_STYLE[d.status] || STATUS_STYLE.discarded}`}>
                        {d.status}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Review panel */}
        <div className="xl:col-span-3">
          <div className="card p-5">
            {!selectedId ? (
              <div className="py-16 text-center">
                <ShieldCheck className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600" />
                <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-300">
                  {isHindi ? 'अभी समीक्षा के लिए कुछ नहीं है' : 'Nothing to review yet'}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {isHindi
                    ? 'कोई बिल निकालें या हाल का दस्तावेज़ चुनें। पुष्टि करने तक हर मान संपादन योग्य रहता है।'
                    : 'Extract a bill or pick a recent document. Every extracted value stays editable until you confirm.'}
                </p>
              </div>
            ) : docQuery.isLoading ? (
              <div className="flex justify-center py-16"><Spinner size="md" /></div>
            ) : docQuery.error ? (
              <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300">
                {getErrorMessage(docQuery.error)}
              </div>
            ) : selectedDoc ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-semibold text-slate-900 dark:text-slate-100">{selectedDoc.filename}</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {DOC_TYPE_LABEL[selectedDoc.docType] || 'Document'} · {selectedDoc.source === 'vision' ? `Vision (${selectedDoc.model || 'model'})` : 'Text parser'}
                      {selectedDoc.confidence !== null && selectedDoc.confidence !== undefined
                        ? ` · Confidence ${Math.round(selectedDoc.confidence * 100)}%`
                        : ''}
                    </p>
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${STATUS_STYLE[selectedDoc.status] || STATUS_STYLE.discarded}`}>
                    {selectedDoc.status}
                  </span>
                </div>

                {(selectedDoc.extracted?.warnings || []).length > 0 && editable && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                    <p className="mb-1 flex items-center gap-1.5 font-semibold">
                      <AlertTriangle className="h-3.5 w-3.5" /> Check these before confirming
                    </p>
                    <ul className="list-disc space-y-1 pl-5">
                      {selectedDoc.extracted.warnings.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {selectedDoc.status === 'confirmed' && result && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                    <p className="flex items-center gap-1.5 font-semibold">
                      <CheckCircle2 className="h-4 w-4" /> Confirmed
                    </p>
                    {result.action === 'receive_stock' && (
                      <ul className="mt-1.5 space-y-0.5">
                        {(result.movements || []).map((m) => (
                          <li key={m.movementId}>
                            {m.productName}: +{m.qty} units ({m.before} → {m.after})
                          </li>
                        ))}
                      </ul>
                    )}
                    {result.action === 'create_order' && (
                      <p className="mt-1.5">
                        Order{' '}
                        <Link to={`/orders/${result.orderId}`} className="font-semibold underline">
                          {result.orderNo}
                        </Link>{' '}
                        created for {formatMoney(result.total, currency)}.
                      </p>
                    )}
                    {result.action === 'save_only' && <p className="mt-1.5">Saved without changing stock or orders.</p>}
                  </div>
                )}

                {selectedDoc.status === 'discarded' && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-300">
                    <p className="flex items-center gap-1.5 font-semibold"><XCircle className="h-4 w-4" /> Discarded</p>
                    <p className="mt-1">Nothing was changed. The discard was recorded in the action audit log.</p>
                  </div>
                )}

                {/* Header fields */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="label" htmlFor="doc-type">Document type</label>
                    <select
                      id="doc-type"
                      value={draft.docType}
                      disabled={!editable}
                      onChange={(e) => setDraft((p) => ({ ...p, docType: e.target.value }))}
                      className="input"
                    >
                      {Object.entries(DOC_TYPE_LABEL).map(([k, label]) => (
                        <option key={k} value={k}>{label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="label" htmlFor="doc-invoice">Invoice / bill number</label>
                    <input
                      id="doc-invoice"
                      value={draft.invoiceNo}
                      disabled={!editable}
                      onChange={(e) => setDraft((p) => ({ ...p, invoiceNo: e.target.value }))}
                      className="input"
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="doc-date">Date</label>
                    <input
                      id="doc-date"
                      type="date"
                      value={draft.date || ''}
                      disabled={!editable}
                      onChange={(e) => setDraft((p) => ({ ...p, date: e.target.value }))}
                      className="input"
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="doc-gstin">GSTIN / Tax ID</label>
                    <input
                      id="doc-gstin"
                      value={draft.gstin}
                      disabled={!editable}
                      onChange={(e) => setDraft((p) => ({ ...p, gstin: e.target.value }))}
                      className="input"
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="doc-supplier">Supplier</label>
                    <input
                      id="doc-supplier"
                      value={draft.supplier}
                      disabled={!editable}
                      onChange={(e) => setDraft((p) => ({ ...p, supplier: e.target.value }))}
                      className="input"
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="doc-customer">{draft.docType === 'sales_invoice' ? 'Customer (required for order)' : 'Customer'}</label>
                    <input
                      id="doc-customer"
                      value={draft.customer}
                      disabled={!editable}
                      onChange={(e) => setDraft((p) => ({ ...p, customer: e.target.value, customerId: '' }))}
                      className="input"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="label" htmlFor="doc-customer-match">Matched customer in VyaparFlow</label>
                    <div className="flex gap-2">
                      <input
                        value={customerSearch}
                        onChange={(e) => setCustomerSearch(e.target.value)}
                        placeholder="Search customers…"
                        disabled={!editable}
                        className="input w-44 shrink-0"
                      />
                      <select
                        id="doc-customer-match"
                        value={draft.customerId || ''}
                        disabled={!editable}
                        onChange={(e) => {
                          const id = e.target.value;
                          const c = customers.find((x) => x.id === id);
                          setDraft((p) => ({ ...p, customerId: id, customer: c ? c.name : p.customer }));
                        }}
                        className="input"
                      >
                        <option value="">— No customer / walk-in —</option>
                        {selectedDoc.extracted?.customerMatch &&
                          !customers.some((c) => c.id === selectedDoc.extracted.customerMatch.id) && (
                            <option value={selectedDoc.extracted.customerMatch.id}>
                              {selectedDoc.extracted.customerMatch.name} (matched)
                            </option>
                          )}
                        {customers.map((c) => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* Line items */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Line items</h3>
                    {editable && (
                      <button type="button" onClick={addLine} className="btn-secondary px-2.5 py-1 text-xs">
                        <Plus className="h-3.5 w-3.5" /> Add line
                      </button>
                    )}
                  </div>

                  {!draft.lineItems.length ? (
                    <div className="rounded-lg border border-dashed border-slate-300 p-5 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                      No line items detected. Add them manually to receive stock or create an order, or save the draft as-is.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {draft.lineItems.map((it, idx) => {
                        const lineTotal = round2((Number(it.qty) || 0) * (Number(it.unitPrice) || 0));
                        return (
                          <div key={idx} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                            <div className="grid grid-cols-2 gap-2 sm:grid-cols-12">
                              <div className="col-span-2 sm:col-span-5">
                                <label className="label text-[11px]">Catalog product</label>
                                <div className="mb-1.5 flex gap-1.5">
                                  <input
                                    value={productSearch}
                                    onChange={(e) => setProductSearch(e.target.value)}
                                    placeholder="Search product…"
                                    disabled={!editable}
                                    className="input w-28 shrink-0 py-1 text-xs"
                                  />
                                  <select
                                    value={it.productId || ''}
                                    disabled={!editable}
                                    onChange={(e) => {
                                      const pid = e.target.value;
                                      const prod = products.find((p) => p.id === pid);
                                      updateLine(idx, {
                                        productId: pid,
                                        name: it.name || (prod ? prod.name : ''),
                                        sku: it.sku || (prod ? prod.sku : null),
                                        unitPrice: it.productId ? it.unitPrice : (prod ? Number(prod.sellPrice ?? prod.sell_price ?? it.unitPrice) || it.unitPrice : it.unitPrice),
                                      });
                                    }}
                                    className={`input py-1 text-xs ${
                                      !it.productId ? 'border-amber-400 dark:border-amber-500' : ''
                                    }`}
                                  >
                                    <option value="">— Select product —</option>
                                    {it.productId && !products.some((p) => p.id === it.productId) && (
                                      <option value={it.productId}>{it.productName || it.name}</option>
                                    )}
                                    {products.map((p) => (
                                      <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>
                                    ))}
                                  </select>
                                </div>
                                <input
                                  value={it.name || ''}
                                  disabled={!editable}
                                  onChange={(e) => updateLine(idx, { name: e.target.value })}
                                  placeholder="Item name on bill"
                                  className="input py-1 text-xs"
                                />
                              </div>
                              <div className="sm:col-span-2">
                                <label className="label text-[11px]">Qty</label>
                                <input
                                  type="number"
                                  min="0"
                                  step="1"
                                  value={it.qty}
                                  disabled={!editable}
                                  onChange={(e) => updateLine(idx, { qty: e.target.value === '' ? '' : Number(e.target.value) })}
                                  className="input py-1 text-xs"
                                />
                              </div>
                              <div className="sm:col-span-2">
                                <label className="label text-[11px]">Unit price</label>
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={it.unitPrice}
                                  disabled={!editable}
                                  onChange={(e) => updateLine(idx, { unitPrice: e.target.value === '' ? '' : Number(e.target.value) })}
                                  className="input py-1 text-xs"
                                />
                              </div>
                              <div className="sm:col-span-1">
                                <label className="label text-[11px]">Tax %</label>
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  step="0.01"
                                  value={it.taxPct}
                                  disabled={!editable}
                                  onChange={(e) => updateLine(idx, { taxPct: e.target.value === '' ? '' : Number(e.target.value) })}
                                  className="input py-1 text-xs"
                                />
                              </div>
                              <div className="flex items-end justify-between sm:col-span-2 sm:flex-col sm:items-end sm:justify-end">
                                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">{formatMoney(lineTotal, currency)}</span>
                                {editable && (
                                  <button
                                    type="button"
                                    onClick={() => removeLine(idx)}
                                    className="mt-1 rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10"
                                    aria-label="Remove line"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                            {!it.productId && (
                              <p className="mt-1.5 flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-400">
                                <AlertTriangle className="h-3 w-3" /> Not mapped to a catalog product yet
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Totals */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-3">
                    <div>
                      <label className="label" htmlFor="doc-notes">Review notes</label>
                      <textarea
                        id="doc-notes"
                        rows={3}
                        value={draft.notes || ''}
                        disabled={!editable}
                        onChange={(e) => setDraft((p) => ({ ...p, notes: e.target.value }))}
                        className="input text-xs"
                        placeholder="Optional note about this bill"
                      />
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3.5 text-sm dark:bg-slate-800/50">
                    <div className="flex justify-between py-1 text-slate-600 dark:text-slate-300">
                      <span>Subtotal</span>
                      <span>{formatMoney(subtotal, currency)}</span>
                    </div>
                    <div className="flex items-center justify-between py-1 text-slate-600 dark:text-slate-300">
                      <span>Discount</span>
                      {editable ? (
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={draft.totals?.discount ?? 0}
                          onChange={(e) => setDraft((p) => ({ ...p, totals: { ...p.totals, discount: e.target.value === '' ? 0 : Number(e.target.value) } }))}
                          className="input w-28 py-1 text-right text-xs"
                        />
                      ) : (
                        <span>{formatMoney(discount, currency)}</span>
                      )}
                    </div>
                    <div className="flex items-center justify-between py-1 text-slate-600 dark:text-slate-300">
                      <span>Tax</span>
                      {editable ? (
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={draft.totals?.tax ?? 0}
                          onChange={(e) => setDraft((p) => ({ ...p, totals: { ...p.totals, tax: e.target.value === '' ? 0 : Number(e.target.value) } }))}
                          className="input w-28 py-1 text-right text-xs"
                        />
                      ) : (
                        <span>{formatMoney(tax, currency)}</span>
                      )}
                    </div>
                    <div className="mt-1 flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-slate-900 dark:border-slate-700 dark:text-slate-100">
                      <span>Total</span>
                      <span>{formatMoney(total, currency)}</span>
                    </div>
                    {selectedDoc.extracted?.totals?.total !== undefined &&
                      Math.abs((selectedDoc.extracted.totals.total || 0) - total) > 0.01 && (
                        <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                          Extracted total was {formatMoney(selectedDoc.extracted.totals.total, currency)}; the editable lines now add up to {formatMoney(total, currency)}.
                        </p>
                      )}
                  </div>
                </div>

                {editable && (
                  <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
                    {unmappedCount > 0 && (
                      <p className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {unmappedCount} line{unmappedCount === 1 ? '' : 's'} still need a catalog product before stock or orders can be updated.
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      {draft.docType === 'sales_invoice' ? (
                        <>
                          <button type="button" onClick={() => requestAction('create_order')} className="btn-primary">
                            <ShoppingCart className="h-4 w-4" /> Create order
                          </button>
                          <button type="button" onClick={() => requestAction('receive_stock')} className="btn-secondary">
                            <Package className="h-4 w-4" /> Receive stock instead
                          </button>
                        </>
                      ) : (
                        <>
                          <button type="button" onClick={() => requestAction('receive_stock')} className="btn-primary">
                            <Package className="h-4 w-4" /> Receive stock
                          </button>
                          <button type="button" onClick={() => requestAction('create_order')} className="btn-secondary">
                            <ShoppingCart className="h-4 w-4" /> Create order instead
                          </button>
                        </>
                      )}
                      <button type="button" onClick={() => requestAction('save_only')} className="btn-secondary">
                        Save without changes
                      </button>
                      <button type="button" onClick={() => setDiscardOpen(true)} className="btn-secondary text-red-600 dark:text-red-400">
                        <Trash2 className="h-4 w-4" /> Discard
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Nothing changes until you confirm. Every confirmation and discard is recorded in the AI action audit log.
                    </p>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(pendingAction)}
        onClose={() => (acting ? undefined : setPendingAction(null))}
        onConfirm={executeAction}
        title={actionMeta?.title || 'Confirm'}
        message={
          actionMeta
            ? `${actionMeta.description}${pendingAction === 'receive_stock' ? ` Lines: ${draft.lineItems.length}, total ${formatMoney(total, currency)}.` : pendingAction === 'create_order' ? ` Customer: ${draft.customer || '—'}, total ${formatMoney(total, currency)}.` : ''}`
            : ''
        }
        confirmLabel={acting ? 'Working…' : actionMeta?.label || 'Confirm'}
        loading={acting}
      />

      <ConfirmDialog
        open={discardOpen}
        onClose={() => (acting ? undefined : setDiscardOpen(false))}
        onConfirm={executeDiscard}
        title="Discard this document?"
        message="The draft will be marked discarded and nothing will be added to stock or orders. This is recorded in the audit log."
        confirmLabel={acting ? 'Discarding…' : 'Discard'}
        loading={acting}
        danger
      />
    </div>
  );
}
