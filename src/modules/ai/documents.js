// Phase 6: document / vision extraction with human review.
// Flow: upload (image/PDF -> vision model, or bill text -> deterministic parser)
//   -> structured draft with catalog matches and confidence
//   -> user reviews/edits -> confirm (normal inventory / order service) or discard
// Every accepted/rejected review is recorded in ai_action_audit. Raw files are never stored.
const { query, withTransaction } = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { applyStockChange } = require('../inventory/stock');
const ordersService = require('../orders/service');
const vision = require('./vision');

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_TEXT = 20000;
const ALLOWED_MIME = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf', 'text/plain', 'text/csv'];

const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const tokensOf = (s) => norm(s).split(/\s+/).filter((t) => t.length > 1);

const ITEM_EXCLUDE =
  /^(sub\s*total|taxable|total|grand|amount|tax|gst|cgst|sgst|igst|utgst|vat|discount|invoice|bill|date|gstin|supplier|customer|buyer|seller|vendor|from|to|ship|phone|mobile|address|terms|thank|signature|round\s*off|balance|paid|rupees|bank|upi|ifsc|account|state|place|reverse|declaration|authori[sz]ed)\b/i;
const HEADER_CELL = /^(#|sr\.?|s\.?no\.?|item|items|description|product|name|sku|code|qty|quantity|unit|rate|price|unit\s*price|amount|total|tax|tax\s*%|gst|gst\s*%|hsn)$/i;

function toNum(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (v === null || v === undefined) return null;
  const cleaned = String(v)
    .replace(/[₹$,]/g, '')
    .replace(/\b(?:rs|inr)\.?/gi, '')
    .replace(/\s+/g, '')
    .trim();
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

const MONTHS = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};

function isoFromParts(y, m, d) {
  const year = Number(y);
  const month = Number(m);
  const day = Number(d);
  if (!(year >= 1990 && year <= 2100 && month >= 1 && month <= 12 && day >= 1 && day <= 31)) return null;
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) return null;
  return dt.toISOString().slice(0, 10);
}

function parseDate(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) return isoFromParts(m[1], m[2], m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (m) {
    let y = Number(m[3]);
    if (y < 100) y += 2000;
    // Indian bills use DD/MM/YYYY
    return isoFromParts(y, m[2], m[1]);
  }
  m = s.match(/^(\d{1,2})\s+([A-Za-z]{3,9}),?\s+(\d{4})$/);
  if (m) {
    const mon = MONTHS[m[2].toLowerCase()];
    if (mon) return isoFromParts(m[3], mon, m[1]);
  }
  return null;
}

function pickLineField(text, labels) {
  const re = new RegExp(`(?:^|\\n)\\s*(?:${labels})\\s*[:\\-]\\s*([^\\r\\n]+)`, 'i');
  const m = re.exec(text);
  return m && m[1] ? m[1].trim().replace(/[.;,]+$/, '').slice(0, 160) : null;
}

function makeItem(name, sku, qty, unitPrice, taxPct, lineTotal) {
  const n = String(name || '').replace(/^\d+[.)]\s*/, '').replace(/\s+/g, ' ').trim();
  if (n.length < 2 || ITEM_EXCLUDE.test(n)) return null;
  const q = toNum(qty);
  const p = toNum(unitPrice);
  if (q === null || p === null || q <= 0 || p < 0) return null;
  const t = taxPct === null || taxPct === undefined ? null : toNum(taxPct);
  const total = lineTotal === null || lineTotal === undefined ? null : toNum(lineTotal);
  return {
    name: n.slice(0, 200),
    sku: sku ? String(sku).trim().slice(0, 80) : null,
    qty: q,
    unit_price: p,
    tax_pct: t !== null && t >= 0 && t <= 100 ? t : null,
    line_total: total !== null && total >= 0 ? total : null,
  };
}

function parseDelimitedLine(line) {
  let sep = null;
  if (line.includes('|')) sep = '|';
  else if (line.includes('\t')) sep = '\t';
  else if (line.includes(',')) sep = ',';
  if (!sep) return null;
  const cells = line.split(sep).map((c) => c.trim());
  while (cells.length && cells[cells.length - 1] === '') cells.pop();
  if (cells.length < 3) return null;
  if (ITEM_EXCLUDE.test(cells[0])) return null;
  if (cells.every((c) => !c || HEADER_CELL.test(c))) return null;

  const name = cells[0].replace(/^\d+[.)]\s*/, '').trim();
  if (name.length < 2) return null;
  const numeric = [];
  for (let i = 1; i < cells.length; i += 1) {
    const n = toNum(cells[i]);
    if (n !== null) numeric.push({ i, n });
  }
  if (numeric.length < 2) return null;

  let sku = null;
  for (let i = 1; i < numeric[0].i; i += 1) {
    if (cells[i] && !HEADER_CELL.test(cells[i])) { sku = cells[i]; break; }
  }
  let qty;
  let unitPrice;
  let taxPct = null;
  let lineTotal = null;
  if (numeric.length >= 4) {
    qty = numeric[0].n;
    unitPrice = numeric[1].n;
    taxPct = numeric[2].n;
    lineTotal = numeric[3].n;
  } else if (numeric.length === 3) {
    qty = numeric[0].n;
    unitPrice = numeric[1].n;
    lineTotal = numeric[2].n;
    if (Math.abs(qty * unitPrice - lineTotal) > Math.max(1, qty * unitPrice * 0.25) && lineTotal <= 40) {
      // Likely a tax percentage column without a printed line total.
      taxPct = lineTotal;
      lineTotal = null;
    }
  } else {
    qty = numeric[0].n;
    unitPrice = numeric[1].n;
  }
  return makeItem(name, sku, qty, unitPrice, taxPct, lineTotal);
}

function parseSpaceLine(line) {
  const clean = line
    .replace(/₹/g, ' ')
    .replace(/\b(?:rs\.?|inr)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean || ITEM_EXCLUDE.test(clean)) return null;

  // "Basmati Rice 5kg x 2 @ 550 = 1100"
  let m = /^(?:\d+[.)]\s*)?(.+?)\s+(?:x|×)\s*(\d+(?:\.\d+)?)\s*(?:@|at)\s*([\d,]+(?:\.\d+)?)\s*(?:(?:=|-)\s*([\d,]+(?:\.\d+)?))?$/i.exec(clean);
  if (m) return makeItem(m[1], null, m[2], m[3], null, m[4] || null);

  const tokens = clean.split(' ');
  if (tokens.length < 3) return null;
  const tail = [];
  let i = tokens.length - 1;
  while (i >= 1 && tail.length < 4) {
    const n = toNum(tokens[i]);
    if (n === null) break;
    tail.unshift(n);
    i -= 1;
  }
  if (tail.length < 2) return null;
  let qty;
  let unitPrice;
  let lineTotal = null;
  if (tail.length >= 3) {
    qty = tail[0];
    unitPrice = tail[1];
    lineTotal = tail[2];
    if (tail.length === 4 && Math.abs(qty * unitPrice - lineTotal) > Math.max(1, qty * unitPrice * 0.25)) {
      lineTotal = tail[3];
    }
  } else {
    qty = tail[0];
    unitPrice = tail[1];
  }
  if (!Number.isInteger(qty) || qty <= 0 || qty > 100000) return null;

  let namePart = tokens.slice(0, i + 1).join(' ').replace(/^\d+[.)]\s*/, '').trim();
  if (namePart.length < 2 || ITEM_EXCLUDE.test(namePart)) return null;
  let sku = null;
  const nameTokens = namePart.split(' ');
  const lastTok = nameTokens[nameTokens.length - 1];
  if (
    nameTokens.length > 1 &&
    /^[A-Z0-9][A-Z0-9._/-]{1,}$/.test(lastTok) &&
    /[0-9]/.test(lastTok) &&
    lastTok === lastTok.toUpperCase()
  ) {
    sku = lastTok;
    nameTokens.pop();
    namePart = nameTokens.join(' ');
  }
  if (namePart.length < 2) return null;
  return makeItem(namePart, sku, qty, unitPrice, null, lineTotal);
}

function lastNumberOnLine(line) {
  const matches = String(line).match(/-?\d[\d,]*(?:\.\d+)?/g);
  if (!matches || !matches.length) return null;
  return toNum(matches[matches.length - 1]);
}

function parseInvoiceText(rawText) {
  const textValue = String(rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = textValue.split('\n');
  const warnings = [];

  const invoiceNo = pickLineField(textValue, 'invoice\\s*(?:no\\.?|number|#)|bill\\s*(?:no\\.?|number|#)|receipt\\s*(?:no\\.?|number|#)|inv\\s*(?:no\\.?|#)');
  const dateRaw = pickLineField(textValue, 'invoice\\s+date|bill\\s+date|dated|date');
  let date = parseDate(dateRaw);
  if (!date) {
    const anyDate = textValue.match(/\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2})\b/);
    if (anyDate) date = parseDate(anyDate[1]);
  }
  const supplier = pickLineField(textValue, 'supplier|seller|vendor|bill\\s+from|from');
  const customer = pickLineField(textValue, 'customer|buyer|bill\\s+to|ship\\s+to|party|client|billed\\s+to');
  const gstMatch = textValue.match(/\b([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z])\b/i);
  const gstin = gstMatch ? gstMatch[1].toUpperCase() : null;

  const head = textValue.slice(0, 800);
  let docType = 'other';
  if (
    /purchase\s+(?:order|bill|invoice)|supplier\s+(?:bill|invoice|copy)|bill\s+from|vendor\s+bill/i.test(head) ||
    (supplier && !customer)
  ) {
    docType = 'purchase_bill';
  } else if (/sales\s+invoice|bill\s+to|invoice\s+to|ship\s+to|customer\s+copy/i.test(head) || (customer && !supplier)) {
    docType = 'sales_invoice';
  }

  const lineItems = [];
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.length < 4) continue;
    if (/^[-=_*#.\s]+$/.test(line)) continue;
    const item = parseDelimitedLine(line) || parseSpaceLine(line);
    if (item) lineItems.push(item);
  }

  const findAmount = (re) => {
    const m = re.exec(textValue);
    return m ? toNum(m[1]) : null;
  };
  let subtotal = findAmount(/(?:sub\s*total|taxable\s+value|taxable\s+amount|net\s+amount)\s*[:\-]?\s*(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)/i);
  const discount = findAmount(/(?:^|\n)\s*(?:discount|less\s*:?\s*discount)\s*[:\-]?\s*(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)/i);
  let tax = findAmount(/(?:total\s+(?:gst|tax)|tax\s+amount|total\s+tax|gst\s+amount|vat\s+amount)\s*[:\-]?\s*(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)/i);
  if (tax === null) {
    let taxSum = 0;
    let foundTaxLine = false;
    for (const rawLine of lines) {
      if (!/\b(?:cgst|sgst|igst|utgst|cess)\b/i.test(rawLine)) continue;
      const n = lastNumberOnLine(rawLine);
      if (n !== null && n >= 0) { taxSum += n; foundTaxLine = true; }
    }
    if (foundTaxLine) tax = round2(taxSum);
  }
  let total = findAmount(
    /(?:^|\n)\s*(?:grand\s+total|total\s+amount|amount\s+payable|net\s+payable|bill\s+total|invoice\s+total|total(?![a-z]))(?!\s*(?:tax|gst|qty|quantity|items|units|discount|weight))[^\n\d]{0,16}(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)/i
  );

  const computedSubtotal = round2(lineItems.reduce((a, it) => a + Number(it.qty) * Number(it.unit_price), 0));
  const computedTax = round2(
    lineItems.reduce((a, it) => a + (Number(it.qty) * Number(it.unit_price) * Number(it.tax_pct || 0)) / 100, 0)
  );
  const sub = subtotal === null ? computedSubtotal : round2(subtotal);
  const disc = discount === null ? 0 : round2(discount);
  const taxVal = tax === null ? computedTax : round2(tax);
  const tot = total === null ? round2(sub - disc + taxVal) : round2(total);

  if (lineItems.length && Math.abs(tot - (sub - disc + taxVal)) > Math.max(1, tot * 0.02)) {
    warnings.push('The printed total differs from line items plus tax and discount. Please review before confirming.');
  }

  const normalizedItems = lineItems.map((it) => ({
    ...it,
    line_total: it.line_total === null ? round2(Number(it.qty) * Number(it.unit_price)) : round2(it.line_total),
  }));

  let confidence = 0.25;
  if (invoiceNo) confidence += 0.15;
  if (date) confidence += 0.1;
  if (normalizedItems.length) confidence += 0.3;
  if (total !== null || subtotal !== null) confidence += 0.1;
  if (supplier || customer) confidence += 0.05;
  if (normalizedItems.length && total !== null) confidence += 0.05;
  if (!warnings.length) confidence += 0.05;
  if (!normalizedItems.length) warnings.push('No line items were detected. Add them manually during review.');

  return {
    doc_type: docType,
    invoice_no: invoiceNo,
    date,
    supplier,
    customer,
    gstin,
    currency: 'INR',
    line_items: normalizedItems.map((it) => ({ ...it, confidence: undefined })),
    totals: { subtotal: sub, discount: disc, tax: taxVal, total: tot },
    confidence: clamp(round2(confidence), 0.2, 0.95),
    warnings,
    parsed_fields: {
      invoice_no: Boolean(invoiceNo),
      date: Boolean(date),
      party: Boolean(supplier || customer),
      line_items: normalizedItems.length,
      totals: { subtotal_explicit: subtotal !== null, tax_explicit: tax !== null, total_explicit: total !== null },
    },
  };
}

// Normalises either the text parser output or an LLM vision response into the review draft.
function normalizeDraft(raw, { source }) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const warnings = Array.isArray(r.warnings) ? r.warnings.map((w) => String(w).slice(0, 240)).slice(0, 12) : [];
  const rawItems = Array.isArray(r.line_items) ? r.line_items : Array.isArray(r.lineItems) ? r.lineItems : Array.isArray(r.items) ? r.items : [];
  const lineItems = [];
  for (const it of rawItems.slice(0, 200)) {
    const name = String(it?.name ?? it?.description ?? it?.item ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
    const qty = toNum(it?.qty ?? it?.quantity ?? it?.units);
    const unitPrice = toNum(it?.unit_price ?? it?.unitPrice ?? it?.price ?? it?.rate);
    const taxPct = toNum(it?.tax_pct ?? it?.taxPct ?? it?.gst ?? it?.tax);
    const lineTotal = toNum(it?.line_total ?? it?.lineTotal ?? it?.amount);
    if (!name || qty === null || qty <= 0 || unitPrice === null || unitPrice < 0) {
      warnings.push('One extracted line item was incomplete and was skipped. Add it manually if needed.');
      continue;
    }
    lineItems.push({
      name,
      sku: it?.sku ? String(it.sku).trim().slice(0, 80) : null,
      qty,
      unitPrice: round2(unitPrice),
      taxPct: taxPct !== null && taxPct >= 0 && taxPct <= 100 ? round2(taxPct) : 0,
      lineTotal: lineTotal !== null && lineTotal >= 0 ? round2(lineTotal) : round2(qty * unitPrice),
    });
  }
  if (!lineItems.length && source === 'vision') warnings.push('No line items were extracted. Add them manually during review.');

  const t = r.totals && typeof r.totals === 'object' ? r.totals : {};
  const subExplicit = toNum(t.subtotal ?? t.sub_total ?? r.subtotal);
  const disc = round2(toNum(t.discount ?? r.discount) || 0);
  const taxExplicit = toNum(t.tax ?? t.total_tax ?? t.gst ?? r.tax);
  const totalExplicit = toNum(t.total ?? t.grand_total ?? t.grandTotal ?? r.total ?? r.grand_total);
  const computedSub = round2(lineItems.reduce((a, it) => a + Number(it.qty) * Number(it.unitPrice), 0));
  const computedTax = round2(
    lineItems.reduce((a, it) => a + (Number(it.qty) * Number(it.unitPrice) * Number(it.taxPct || 0)) / 100, 0)
  );
  const subtotal = subExplicit === null ? computedSub : round2(subExplicit);
  const tax = taxExplicit === null ? computedTax : round2(taxExplicit);
  const total = totalExplicit === null ? round2(subtotal - disc + tax) : round2(totalExplicit);
  if (lineItems.length && Math.abs(total - (subtotal - disc + tax)) > Math.max(1, total * 0.02)) {
    const msg = 'The printed total differs from line items plus tax and discount. Please review before confirming.';
    if (!warnings.includes(msg)) warnings.push(msg);
  }

  const rawType = String(r.doc_type ?? r.docType ?? '').toLowerCase();
  const docType = ['purchase_bill', 'sales_invoice', 'other'].includes(rawType)
    ? rawType
    : r.supplier && !r.customer
      ? 'purchase_bill'
      : r.customer && !r.supplier
        ? 'sales_invoice'
        : 'other';

  const rawDate = r.date ?? null;
  const date = rawDate ? parseDate(String(rawDate).slice(0, 10)) || parseDate(String(rawDate)) : null;

  const rawConf = Number(r.confidence);
  const confidence = Number.isFinite(rawConf)
    ? clamp(round2(rawConf > 1 ? rawConf / 100 : rawConf), 0, 1)
    : source === 'vision'
      ? 0.7
      : 0.5;

  return {
    docType,
    invoiceNo: r.invoice_no ?? r.invoiceNo ?? null,
    date,
    supplier: r.supplier ?? r.seller ?? r.vendor ?? null,
    customer: r.customer ?? r.buyer ?? null,
    customerId: null,
    customerMatch: null,
    gstin: r.gstin ?? r.gst ?? null,
    currency: 'INR',
    lineItems,
    totals: { subtotal, discount: disc, tax, total },
    confidence,
    warnings: [...new Set(warnings)].slice(0, 12),
    reviewRequired: true,
    source,
  };
}

// ------------------------------------------------------------------ catalog matching
async function loadCatalog(tenantId) {
  const { rows } = await query(
    `SELECT id, name, sku, unit, on_hand, cost_price, sell_price
       FROM products WHERE tenant_id = $1 AND status = 'active' ORDER BY name ASC LIMIT 1000`,
    [tenantId]
  );
  return rows;
}

function scoreProduct(item, product) {
  const itemSku = norm(item.sku);
  const prodSku = norm(product.sku);
  if (itemSku && prodSku && itemSku === prodSku) return { confidence: 1, method: 'sku' };
  const a = norm(item.name);
  const b = norm(product.name);
  if (!a || !b) return null;
  if (a === b) return { confidence: 0.97, method: 'name' };
  const at = tokensOf(item.name);
  const bt = tokensOf(product.name);
  if (!at.length || !bt.length) return null;
  const bSet = new Set(bt);
  const aSet = new Set(at);
  const aInB = at.filter((t) => bSet.has(t)).length;
  const bInA = bt.filter((t) => aSet.has(t)).length;
  if (aInB === 0 && bInA === 0) return null;
  const covA = aInB / at.length;
  const covB = bInA / bt.length;
  if (covA >= 0.6 || covB >= 0.8) {
    return { confidence: round2(0.55 + 0.35 * Math.max(covA, covB)), method: 'name_tokens' };
  }
  return null;
}

async function enrichDraft(tenantId, draft) {
  const [products, customers] = await Promise.all([
    loadCatalog(tenantId),
    query('SELECT id, name FROM customers WHERE tenant_id = $1 ORDER BY name ASC LIMIT 1000', [tenantId]),
  ]);

  const warnings = [...(draft.warnings || [])];
  const lineItems = (draft.lineItems || []).map((it) => {
    let best = null;
    for (const p of products) {
      const s = scoreProduct(it, p);
      if (s && (!best || s.confidence > best.confidence)) best = { ...s, product: p };
    }
    if (best && best.confidence >= 0.6) {
      return {
        ...it,
        productId: best.product.id,
        productName: best.product.name,
        productSku: best.product.sku,
        matchConfidence: best.confidence,
        matchMethod: best.method,
      };
    }
    warnings.push(`Line "${it.name}" did not match a product in your catalog — map it during review.`);
    return { ...it, productId: null, productName: null, productSku: null, matchConfidence: 0, matchMethod: null };
  });

  let customerMatch = null;
  if (draft.customer) {
    const target = norm(draft.customer);
    const tt = tokensOf(draft.customer);
    let best = null;
    for (const c of customers.rows) {
      const cn = norm(c.name);
      if (!cn) continue;
      let conf = 0;
      if (cn === target) conf = 0.97;
      else {
        const ct = tokensOf(c.name);
        const targetSet = new Set(tt);
        const matched = ct.filter((t) => targetSet.has(t)).length;
        const cov = tt.length ? matched / tt.length : 0;
        const covC = ct.length ? matched / ct.length : 0;
        if (cov >= 0.7 || covC >= 0.8) conf = round2(0.55 + 0.35 * Math.max(cov, covC));
      }
      if (conf >= 0.6 && (!best || conf > best.confidence)) best = { id: c.id, name: c.name, confidence: conf };
    }
    customerMatch = best;
  }

  return {
    ...draft,
    lineItems,
    customerMatch,
    customerId: customerMatch?.id || null,
    warnings: [...new Set(warnings)].slice(0, 16),
  };
}

// ------------------------------------------------------------------ persistence / API shape
function toApi(row) {
  if (!row) return null;
  return {
    id: row.id,
    filename: row.filename,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes || 0),
    source: row.source,
    status: row.status,
    docType: row.doc_type,
    model: row.model,
    confidence: row.confidence === null || row.confidence === undefined ? null : Number(row.confidence),
    extracted: row.extracted || {},
    reviewed: row.reviewed || null,
    reviewResult: row.review_result || null,
    linkedOrderId: row.linked_order_id || null,
    errorMessage: row.error_message || null,
    confirmedAt: row.confirmed_at || null,
    discardedAt: row.discarded_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function decodeBase64(input) {
  const raw = String(input || '').trim();
  const stripped = raw.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
  if (!stripped || !/^[A-Za-z0-9+/]+={0,2}$/.test(stripped) || stripped.length % 4 !== 0) {
    throw new ApiError(400, 'The uploaded file is not valid base64 data.', 'VALIDATION_ERROR');
  }
  const buffer = Buffer.from(stripped, 'base64');
  if (!buffer.length) throw new ApiError(400, 'The uploaded file is empty.', 'VALIDATION_ERROR');
  if (buffer.length > MAX_BYTES) {
    throw new ApiError(413, 'The file is too large. Please upload a file up to 5 MB.', 'FILE_TOO_LARGE');
  }
  return { buffer, base64: stripped, size: buffer.length };
}

async function getDocument(tenantId, userId, id) {
  const { rows } = await query('SELECT * FROM ai_documents WHERE id = $1 AND tenant_id = $2 AND user_id = $3', [id, tenantId, userId]);
  if (!rows[0]) throw new ApiError(404, 'Document not found', 'NOT_FOUND');
  return toApi(rows[0]);
}

async function listDocuments(tenantId, userId) {
  const { rows } = await query(
    `SELECT id, filename, mime_type, size_bytes, source, status, doc_type, model, confidence,
            linked_order_id, confirmed_at, discarded_at, created_at, updated_at
       FROM ai_documents WHERE tenant_id = $1 AND user_id = $2
      ORDER BY created_at DESC LIMIT 25`,
    [tenantId, userId]
  );
  return rows.map((r) => ({
    id: r.id,
    filename: r.filename,
    mimeType: r.mime_type,
    sizeBytes: Number(r.size_bytes || 0),
    source: r.source,
    status: r.status,
    docType: r.doc_type,
    model: r.model,
    confidence: r.confidence === null ? null : Number(r.confidence),
    linkedOrderId: r.linked_order_id || null,
    confirmedAt: r.confirmed_at || null,
    discardedAt: r.discarded_at || null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

async function extractDocument(tenantId, userId, { filename, mimeType, dataBase64, text }) {
  const mt = String(mimeType || '').toLowerCase().trim();
  if (!ALLOWED_MIME.includes(mt)) {
    throw new ApiError(400, 'Unsupported file type. Upload an image (PNG/JPG/WEBP), a PDF, or plain text/CSV.', 'UNSUPPORTED_FILE');
  }
  const cleanName = String(filename || 'document').replace(/[\\/]/g, '_').trim().slice(0, 200) || 'document';
  let decoded = null;
  if (dataBase64) decoded = decodeBase64(dataBase64);
  let bodyText = typeof text === 'string' ? text.trim() : '';
  if (bodyText.length > MAX_TEXT) {
    throw new ApiError(400, `Bill text is too long (max ${MAX_TEXT} characters).`, 'VALIDATION_ERROR');
  }

  let draft;
  let source;
  let model = null;

  if (!bodyText && decoded && (mt === 'text/plain' || mt === 'text/csv')) {
    bodyText = decoded.buffer.toString('utf8').trim().slice(0, MAX_TEXT);
  }

  if (bodyText) {
    source = 'text';
    const parsed = parseInvoiceText(bodyText);
    draft = normalizeDraft(parsed, { source: 'text' });
    // Preserve parser confidence (text parser already scores completeness).
    draft.confidence = parsed.confidence;
    draft.warnings = parsed.warnings;
  } else if (decoded) {
    source = 'vision';
    const out = await vision.extractWithVision({ base64: decoded.base64, mimeType: mt, filename: cleanName });
    draft = normalizeDraft(out.raw, { source: 'vision' });
    model = `${out.provider}:${out.model}`;
  } else {
    throw new ApiError(400, 'Provide a file to upload or paste the bill text.', 'VALIDATION_ERROR');
  }

  draft = await enrichDraft(tenantId, draft);

  const { rows } = await query(
    `INSERT INTO ai_documents
       (tenant_id, user_id, filename, mime_type, size_bytes, source, status, doc_type, model, confidence, extracted)
     VALUES ($1,$2,$3,$4,$5,$6,'extracted',$7,$8,$9,$10)
     RETURNING *`,
    [
      tenantId,
      userId,
      cleanName,
      mt,
      decoded ? decoded.size : Buffer.byteLength(bodyText, 'utf8'),
      source,
      draft.docType,
      model,
      draft.confidence,
      JSON.stringify(draft),
    ]
  );
  return toApi(rows[0]);
}

function sanitizeReviewed(existingDraft, reviewed) {
  const base = existingDraft || {};
  const src = reviewed && typeof reviewed === 'object' ? reviewed : base;
  const rawItems = Array.isArray(src.lineItems) ? src.lineItems : Array.isArray(base.lineItems) ? base.lineItems : [];
  const lineItems = rawItems.slice(0, 200).map((it) => {
    const qtyNum = Number(it.qty);
    const unitPrice = Number(it.unitPrice ?? it.unit_price ?? 0);
    const taxPct = Number(it.taxPct ?? it.tax_pct ?? 0);
    return {
      name: String(it.name || '').trim().slice(0, 200),
      sku: it.sku ? String(it.sku).trim().slice(0, 80) : null,
      productId: it.productId || it.product_id || null,
      qty: Number.isFinite(qtyNum) ? qtyNum : 0,
      unitPrice: Number.isFinite(unitPrice) ? round2(unitPrice) : 0,
      taxPct: Number.isFinite(taxPct) ? round2(taxPct) : 0,
      lineTotal: round2((Number.isFinite(qtyNum) ? qtyNum : 0) * (Number.isFinite(unitPrice) ? unitPrice : 0)),
    };
  });
  const t = src.totals && typeof src.totals === 'object' ? src.totals : base.totals || {};
  const subtotal = round2(lineItems.reduce((a, it) => a + it.qty * it.unitPrice, 0));
  const discount = Math.max(0, round2(Number(t.discount) || 0));
  const tax = Math.max(0, round2(Number(t.tax) || 0));
  const total = t.total !== undefined && t.total !== null && Number.isFinite(Number(t.total))
    ? round2(Number(t.total))
    : round2(subtotal - discount + tax);
  const docTypeRaw = String(src.docType || src.doc_type || base.docType || 'other');
  const docType = ['purchase_bill', 'sales_invoice', 'other'].includes(docTypeRaw) ? docTypeRaw : 'other';
  return {
    docType,
    invoiceNo: (src.invoiceNo ?? src.invoice_no ?? base.invoiceNo ?? null) || null,
    date: src.date ?? base.date ?? null,
    supplier: src.supplier ?? base.supplier ?? null,
    customer: src.customer ?? base.customer ?? null,
    customerId: src.customerId ?? src.customer_id ?? base.customerId ?? null,
    gstin: src.gstin ?? base.gstin ?? null,
    currency: 'INR',
    lineItems,
    totals: { subtotal, discount, tax, total },
    notes: src.notes ? String(src.notes).slice(0, 500) : null,
  };
}

function validateActionLines(lineItems, { requireProduct = true } = {}) {
  const badQty = lineItems.find((it) => !Number.isInteger(it.qty) || it.qty <= 0);
  if (badQty) {
    throw new ApiError(400, `Line "${badQty.name || 'item'}" needs a whole-number quantity greater than 0.`, 'VALIDATION_ERROR');
  }
  if (requireProduct) {
    const missing = lineItems.find((it) => !it.productId);
    if (missing) {
      throw new ApiError(400, `Line "${missing.name || 'item'}" is not mapped to a product. Pick a product before confirming.`, 'VALIDATION_ERROR');
    }
  }
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const bad = lineItems.find((it) => it.productId && !uuidRe.test(String(it.productId)));
  if (bad) throw new ApiError(400, 'One of the selected products is invalid.', 'VALIDATION_ERROR');
}

async function audit(clientOrQuery, { tenantId, userId, action, entityId, accepted, detail }) {
  const runner = clientOrQuery || { query };
  await runner.query(
    `INSERT INTO ai_action_audit (tenant_id, user_id, action, entity_type, entity_id, accepted, detail)
     VALUES ($1,$2,$3,'ai_document',$4,$5,$6)`,
    [tenantId, userId, action, entityId, accepted, JSON.stringify(detail || {})]
  );
}

async function confirmDocument(tenantId, userId, id, { action, reviewed }) {
  const { rows } = await query('SELECT * FROM ai_documents WHERE id = $1 AND tenant_id = $2 AND user_id = $3', [id, tenantId, userId]);
  const doc = rows[0];
  if (!doc) throw new ApiError(404, 'Document not found', 'NOT_FOUND');
  if (doc.status !== 'extracted') {
    throw new ApiError(409, `This document was already ${doc.status}. Upload it again to create a new draft.`, 'INVALID_STATE');
  }
  if (!['receive_stock', 'create_order', 'save_only'].includes(action)) {
    throw new ApiError(400, 'Unsupported confirmation action.', 'VALIDATION_ERROR');
  }
  const review = sanitizeReviewed(doc.extracted, reviewed);
  const noteBase = `AI bill ${review.invoiceNo || doc.filename}`.slice(0, 420);

  if (action === 'receive_stock') {
    if (!review.lineItems.length) throw new ApiError(400, 'Add at least one line item to receive stock.', 'VALIDATION_ERROR');
    validateActionLines(review.lineItems, { requireProduct: true });
    const productIds = [...new Set(review.lineItems.map((it) => it.productId))];
    const prodRes = await query(
      'SELECT id, name FROM products WHERE tenant_id = $1 AND id = ANY($2::uuid[])',
      [tenantId, productIds]
    );
    const prodMap = new Map(prodRes.rows.map((p) => [p.id, p.name]));
    const unknown = productIds.find((pid) => !prodMap.has(pid));
    if (unknown) throw new ApiError(400, 'One or more selected products are not in this workspace.', 'VALIDATION_ERROR');

    const updated = await withTransaction(async (client) => {
      const movements = [];
      for (const it of review.lineItems) {
        const mv = await applyStockChange(client, {
          tenantId,
          productId: it.productId,
          delta: it.qty,
          type: 'PURCHASE_IN',
          refType: 'ai_document',
          refId: doc.id,
          userId,
          note: `${noteBase}${it.name ? ` · ${it.name}` : ''}`.slice(0, 500),
        });
        movements.push({
          productId: it.productId,
          productName: prodMap.get(it.productId),
          qty: it.qty,
          before: Number(mv.before_qty),
          after: Number(mv.after_qty),
          movementId: mv.id,
        });
      }
      const result = { action, movements };
      const upd = await client.query(
        `UPDATE ai_documents
            SET status = 'confirmed', doc_type = $3, reviewed = $4, review_result = $5,
                reviewed_by = $2, confirmed_at = now(), updated_at = now()
          WHERE id = $1 RETURNING *`,
        [doc.id, userId, review.docType, JSON.stringify(review), JSON.stringify(result)]
      );
      await audit(client, {
        tenantId,
        userId,
        action: 'document_confirm',
        entityId: doc.id,
        accepted: true,
        detail: { confirm_action: action, doc_type: review.docType, movements: movements.map((m) => ({ productId: m.productId, qty: m.qty })) },
      });
      return upd.rows[0];
    });
    return toApi(updated);
  }

  if (action === 'create_order') {
    if (!review.lineItems.length) throw new ApiError(400, 'Add at least one line item to create an order.', 'VALIDATION_ERROR');
    validateActionLines(review.lineItems, { requireProduct: true });
    const items = review.lineItems.map((it) => ({ productId: it.productId, qty: it.qty }));
    const order = await ordersService.create(tenantId, userId, {
      customerId: review.customerId || null,
      items,
      discount: 0,
    });
    const result = { action, orderId: order.id, orderNo: order.order_no, total: order.total };
    try {
      const { rows: upd } = await query(
        `UPDATE ai_documents
            SET status = 'confirmed', doc_type = $3, reviewed = $4, review_result = $5,
                linked_order_id = $6, reviewed_by = $2, confirmed_at = now(), updated_at = now()
          WHERE id = $1 RETURNING *`,
        [doc.id, userId, review.docType, JSON.stringify(review), JSON.stringify(result), order.id]
      );
      await audit(null, {
        tenantId,
        userId,
        action: 'document_confirm',
        entityId: doc.id,
        accepted: true,
        detail: { confirm_action: action, doc_type: review.docType, order_id: order.id, order_no: order.order_no },
      });
      return toApi(upd[0]);
    } catch (err) {
      console.error('[AI documents] order created but document audit update failed:', err?.message || err);
      throw err;
    }
  }

  // save_only: keep reviewed draft without touching stock or orders.
  const updated = await withTransaction(async (client) => {
    const upd = await client.query(
      `UPDATE ai_documents
          SET status = 'confirmed', doc_type = $3, reviewed = $4, review_result = $5,
              reviewed_by = $2, confirmed_at = now(), updated_at = now()
        WHERE id = $1 RETURNING *`,
      [doc.id, userId, review.docType, JSON.stringify(review), JSON.stringify({ action })]
    );
    await audit(client, {
      tenantId,
      userId,
      action: 'document_confirm',
      entityId: doc.id,
      accepted: true,
      detail: { confirm_action: action, doc_type: review.docType },
    });
    return upd.rows[0];
  });
  return toApi(updated);
}

async function discardDocument(tenantId, userId, id, { reason } = {}) {
  const { rows } = await query('SELECT * FROM ai_documents WHERE id = $1 AND tenant_id = $2 AND user_id = $3', [id, tenantId, userId]);
  const doc = rows[0];
  if (!doc) throw new ApiError(404, 'Document not found', 'NOT_FOUND');
  if (doc.status !== 'extracted') {
    throw new ApiError(409, `This document was already ${doc.status}.`, 'INVALID_STATE');
  }
  const cleanReason = reason ? String(reason).trim().slice(0, 300) : null;
  const updated = await withTransaction(async (client) => {
    const upd = await client.query(
      `UPDATE ai_documents
          SET status = 'discarded', reviewed_by = $2, discarded_at = now(), updated_at = now(),
              review_result = $3
        WHERE id = $1 RETURNING *`,
      [doc.id, userId, JSON.stringify({ action: 'discard', reason: cleanReason })]
    );
    await audit(client, {
      tenantId,
      userId,
      action: 'document_discard',
      entityId: doc.id,
      accepted: false,
      detail: { reason: cleanReason },
    });
    return upd.rows[0];
  });
  return toApi(updated);
}

module.exports = {
  ALLOWED_MIME,
  MAX_BYTES,
  MAX_TEXT,
  extractDocument,
  listDocuments,
  getDocument,
  confirmDocument,
  discardDocument,
  parseInvoiceText,
  normalizeDraft,
  enrichDraft,
  decodeBase64,
  _internal: { parseDate, parseSpaceLine, parseDelimitedLine, sanitizeReviewed, scoreProduct, toNum },
};
