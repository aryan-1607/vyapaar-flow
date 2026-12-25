// F15: Escape SQL LIKE/ILIKE wildcards (%, _, \) so user input matches literally.
function escapeLike(str) {
  return String(str || '').replace(/[\\%_]/g, '\\$&');
}

function likePattern(str) {
  return `%${escapeLike(str)}%`;
}

// Split a search phrase into unique lowercase tokens (used for "all words must match" search).
function splitTokens(str, max = 6) {
  const seen = new Set();
  const out = [];
  for (const raw of String(str || '').toLowerCase().split(/\s+/)) {
    const t = raw.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    if (!t) continue;
    if (seen.has(t)) continue;
    seen.add(t);
    out.push(t);
    if (out.length >= max) break;
  }
  return out;
}

module.exports = { escapeLike, likePattern, splitTokens };
