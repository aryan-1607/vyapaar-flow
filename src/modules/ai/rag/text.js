// Shared text utilities for RAG indexing and retrieval.
const crypto = require('crypto');

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'is', 'are', 'was', 'were', 'to', 'of', 'in', 'on', 'for', 'and', 'or', 'how', 'what', 'why',
  'when', 'where', 'do', 'does', 'did', 'i', 'my', 'me', 'we', 'our', 'you', 'your', 'can', 'could', 'should',
  'please', 'tell', 'show', 'give', 'about', 'with', 'from', 'by', 'it', 'this', 'that', 'kya', 'kaise', 'hai',
  'ka', 'ki', 'ke', 'me', 'mein', 'ko', 'se', 'ek', 'aur', 'bhi', 'karna', 'karne', 'liye',
  'vyaparflow', 'vyapar', 'flow',
]);

function tokenize(text, max = Infinity) {
  const words = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
  const unique = [...new Set(words)];
  return Number.isFinite(max) ? unique.slice(0, max) : unique;
}

function countWord(hay, term) {
  const esc = String(term).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:^|[^a-z0-9])${esc}`, 'g');
  const m = hay.match(re);
  return m ? m.length : 0;
}

// Whole-word-prefix scoring so "order" does not match "reorder" and "stock" does not match "restock".
function scoreText(tokens, title, body) {
  const t = String(title || '').toLowerCase();
  const hay = `${t} ${String(body || '').toLowerCase()}`;
  let score = 0;
  for (const tok of tokens) {
    if (countWord(t, tok) > 0) score += 3;
    score += Math.min(countWord(hay, tok), 3);
  }
  return score;
}

function snippet(body, max = 180) {
  const clean = String(body || '').replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function contentHash(...parts) {
  const h = crypto.createHash('sha256');
  for (const p of parts) {
    h.update(String(p ?? ''));
    h.update('\u0000');
  }
  return h.digest('hex');
}

// Split long text into overlapping chunks. Short help/product docs stay a single chunk.
function chunkText(text, { maxChars = 900, overlap = 120 } = {}) {
  const clean = String(text || '').replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const paragraphs = clean.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const pieces = [];
  for (const para of paragraphs) {
    if (para.length <= maxChars) {
      pieces.push(para);
      continue;
    }
    // Hard-wrap oversized paragraphs on sentence or word boundaries.
    let start = 0;
    while (start < para.length) {
      let end = Math.min(para.length, start + maxChars);
      if (end < para.length) {
        const slice = para.slice(start, end);
        const boundary = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('? '), slice.lastIndexOf('! '), slice.lastIndexOf(' '));
        if (boundary > maxChars * 0.5) end = start + boundary + 1;
      }
      pieces.push(para.slice(start, end).trim());
      if (end >= para.length) break;
      start = Math.max(end - overlap, start + 1);
    }
  }

  const chunks = [];
  let current = '';
  for (const piece of pieces) {
    const next = current ? `${current}\n${piece}` : piece;
    if (next.length <= maxChars) {
      current = next;
    } else {
      if (current) chunks.push(current);
      current = piece;
    }
  }
  if (current) chunks.push(current);
  return chunks.filter(Boolean);
}

module.exports = { STOP_WORDS, tokenize, countWord, scoreText, snippet, contentHash, chunkText };
