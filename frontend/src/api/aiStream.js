// Streaming AI chat over Server-Sent Events using fetch (axios does not expose a
// browser-readable stream). Handles auth header, one silent token refresh on 401,
// pre-stream JSON errors, heartbeats and abort (Stop button).
import { getToken, silentRefresh } from './client';

const API_BASE = import.meta.env.VITE_API_URL || '/api/v1';

function abortError() {
  const err = new Error('Request aborted');
  err.name = 'AbortError';
  err.code = 'ABORTED';
  return err;
}

function networkError() {
  const err = new Error('Unable to connect to server');
  err.code = 'NETWORK_ERROR';
  err.status = 0;
  return err;
}

function errorFromPayload(payload, status) {
  const e = payload?.error || {};
  const err = new Error(e.message || 'Something went wrong');
  err.status = status;
  err.code = e.code || 'ERROR';
  if (e.retryAfterSeconds) err.retryAfterSeconds = e.retryAfterSeconds;
  return err;
}

// Incremental SSE parser. Feed decoded text chunks with push(); call flush() at end.
// Supports multi-line data, CRLF, comments (": ping") and named events.
export function createSseParser(onEvent) {
  let buffer = '';
  let eventName = 'message';
  let dataLines = [];

  const dispatch = () => {
    if (!dataLines.length) {
      eventName = 'message';
      return;
    }
    const raw = dataLines.join('\n');
    let data = raw;
    try {
      data = JSON.parse(raw);
    } catch {
      // keep raw string for non-JSON events
    }
    const name = eventName;
    eventName = 'message';
    dataLines = [];
    onEvent(name, data);
  };

  const processLine = (rawLine) => {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
    if (line === '') {
      dispatch();
      return;
    }
    if (line.startsWith(':')) return; // heartbeat / comment
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'event') eventName = value || 'message';
    else if (field === 'data') dataLines.push(value);
  };

  return {
    push(chunk) {
      buffer += chunk;
      let idx;
      while ((idx = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 1);
        processLine(line);
      }
    },
    flush() {
      if (buffer.length) {
        processLine(buffer);
        buffer = '';
      }
      dispatch();
    },
  };
}

// POST /ai/chat/stream and dispatch SSE events to onEvent(eventName, payload).
export async function streamChat({ conversationId = null, message, signal, onEvent = () => {} }) {
  const doFetch = (token) =>
    fetch(`${API_BASE}/ai/chat/stream`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ conversationId: conversationId || null, message }),
      signal,
    });

  let res;
  try {
    res = await doFetch(getToken());
  } catch (err) {
    if (err?.name === 'AbortError' || signal?.aborted) throw abortError();
    throw networkError();
  }

  // Access token expired: try one silent refresh and retry the stream.
  if (res.status === 401) {
    let payload = null;
    try {
      payload = await res.clone().json();
    } catch {
      payload = null;
    }
    if (payload?.error?.code === 'UNAUTHORIZED') {
      try {
        const newToken = await silentRefresh();
        res = await doFetch(newToken);
      } catch (err) {
        if (err?.name === 'AbortError' || signal?.aborted) throw abortError();
        if (err?.code) throw err;
        throw networkError();
      }
    }
  }

  if (!res.ok) {
    let payload = null;
    try {
      payload = await res.json();
    } catch {
      payload = null;
    }
    throw errorFromPayload(payload, res.status);
  }

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('text/event-stream') || !res.body) {
    // Server answered with plain JSON (e.g. non-streaming compatibility response).
    let payload = null;
    try {
      payload = await res.json();
    } catch {
      payload = null;
    }
    if (payload?.success && payload.data) {
      onEvent('done', payload.data);
      return;
    }
    throw errorFromPayload(payload, res.status);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const parser = createSseParser(onEvent);
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      parser.push(decoder.decode(value, { stream: true }));
    }
    parser.push(decoder.decode());
    parser.flush();
  } catch (err) {
    if (err?.name === 'AbortError' || signal?.aborted) throw abortError();
    throw err;
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }
}
