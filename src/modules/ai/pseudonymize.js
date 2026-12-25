// Pseudonymizer: replaces customer and supplier names with deterministic placeholders
// before tool results are sent to external LLM providers (especially free tiers),
// and restores the real names in the assistant's final text.

const NAME_KEYS = new Set(['customer', 'customerName', 'customer_name', 'supplier', 'supplierName', 'supplier_name']);

function createPseudonymizer() {
  const realToToken = new Map();
  const tokenToReal = new Map();
  const counters = { CUSTOMER: 0, SUPPLIER: 0 };

  function register(kind, realName) {
    const name = String(realName || '').trim();
    if (!name) return name;
    const prefix = kind === 'SUPPLIER' ? 'SUPPLIER' : 'CUSTOMER';
    const key = `${prefix}:${name.toLowerCase()}`;
    if (realToToken.has(key)) return realToToken.get(key);
    counters[prefix] += 1;
    const token = `${prefix}_${counters[prefix]}`;
    realToToken.set(key, token);
    tokenToReal.set(token, name);
    return token;
  }

  function maskValue(value, keyHint = '') {
    if (value === null || value === undefined) return value;
    if (typeof value === 'string') {
      if (NAME_KEYS.has(keyHint)) {
        const kind = keyHint.toLowerCase().includes('supplier') ? 'SUPPLIER' : 'CUSTOMER';
        return register(kind, value);
      }
      return value;
    }
    if (Array.isArray(value)) {
      return value.map((item) => maskValue(item, keyHint));
    }
    if (typeof value === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(value)) {
        out[k] = maskValue(v, k);
      }
      return out;
    }
    return value;
  }

  function restoreText(text) {
    let out = String(text || '');
    for (const [token, real] of tokenToReal.entries()) {
      out = out.split(token).join(real);
    }
    return out;
  }

  return {
    maskValue,
    restoreText,
    getMapSize: () => tokenToReal.size,
  };
}

module.exports = { createPseudonymizer };
