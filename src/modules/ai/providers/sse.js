// Minimal SSE `data:` line reader that works with Node 22 fetch Response bodies.

async function* sseData(response) {
  const body = response.body;
  if (!body) return;
  const decoder = new TextDecoder();
  let buffer = '';
  const emit = function* (text) {
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data) yield data;
    }
  };
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true });
    let idx;
    while ((idx = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 1);
      const trimmed = line.trim();
      if (trimmed.startsWith('data:')) {
        const data = trimmed.slice(5).trim();
        if (data) yield data;
      }
    }
  }
  buffer += decoder.decode();
  if (buffer.trim()) yield* emit(buffer);
}

function parseErrorBody(text) {
  try {
    const j = JSON.parse(text);
    return j?.error?.message || j?.message || text.slice(0, 300);
  } catch {
    return String(text || '').slice(0, 300);
  }
}

class ProviderError extends Error {
  constructor(message, { code = 'PROVIDER_ERROR', status = 0, retryable = false } = {}) {
    super(message);
    this.name = 'ProviderError';
    this.code = code;
    this.status = status;
    this.retryable = retryable;
  }
}

module.exports = { sseData, parseErrorBody, ProviderError };
