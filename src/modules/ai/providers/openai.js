// OpenAI-compatible Chat Completions provider (works with OpenAI, Azure-compatible gateways,
// OpenRouter, Groq, local vLLM/Ollama OpenAI endpoints, etc. via AI_BASE_URL).
const { sseData, parseErrorBody, ProviderError } = require('./sse');
const { parseRetryAfterMs, updateRateLimits, recordSuccess, recordFailure } = require('./gateway');

const name = 'openai';

function toOpenAiMessages(messages) {
  return messages.map((m) => {
    if (m.role === 'assistant' && m.toolCalls?.length) {
      return {
        role: 'assistant',
        content: m.content || null,
        tool_calls: m.toolCalls.map((tc) => ({
          id: tc.id,
          type: 'function',
          function: { name: tc.name, arguments: JSON.stringify(tc.arguments || {}) },
        })),
      };
    }
    if (m.role === 'tool') {
      return { role: 'tool', tool_call_id: m.toolCallId, content: m.content };
    }
    return { role: m.role, content: m.content };
  });
}

function toOpenAiTools(tools) {
  if (!tools?.length) return undefined;
  return tools.map((t) => ({
    type: 'function',
    function: { name: t.name, description: t.description, parameters: t.parameters },
  }));
}

function parseToolCalls(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((tc) => {
      let args = {};
      try {
        args = tc.function?.arguments ? JSON.parse(tc.function.arguments) : {};
      } catch {
        args = { __invalidJson: String(tc.function?.arguments || '').slice(0, 200) };
      }
      return { id: tc.id || `call_${Math.random().toString(36).slice(2, 10)}`, name: tc.function?.name || '', arguments: args };
    })
    .filter((tc) => tc.name);
}

async function readError(res) {
  let text = '';
  try {
    text = await res.text();
  } catch {
    // ignore
  }
  return { text, message: parseErrorBody(text) };
}

async function chat({
  cfg,
  model,
  messages,
  tools,
  toolChoice = 'auto',
  temperature = 0.1,
  maxTokens = 700,
  signal,
  stream = false,
  onDelta,
  promptCacheKey = false,
  cacheKey,
}) {
  const url = `${String(cfg.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '')}/chat/completions`;
  const baseBody = {
    model,
    messages: toOpenAiMessages(messages),
    temperature,
    [cfg.maxTokensParam || 'max_tokens']: maxTokens,
  };
  const openAiTools = toOpenAiTools(tools);
  if (openAiTools) {
    baseBody.tools = openAiTools;
    baseBody.tool_choice = toolChoice === 'none' ? 'none' : 'auto';
  }
  if (promptCacheKey && cacheKey) baseBody.prompt_cache_key = cacheKey;

  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${cfg.apiKey}`,
  };

  const doRequest = async (body) => {
    const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal });
    updateRateLimits(cfg.provider || name, res.headers);
    if (!res.ok) {
      const { text, message } = await readError(res);
      const retryAfterMs = parseRetryAfterMs(res.headers?.get?.('retry-after'));
      const err = new ProviderError(message || `Provider returned HTTP ${res.status}`, {
        code: res.status === 401 || res.status === 403 ? 'PROVIDER_AUTH' : `PROVIDER_HTTP_${res.status}`,
        status: res.status,
        retryable: res.status === 429 || res.status >= 500,
      });
      err.retryAfterMs = retryAfterMs;
      err.bodyText = text;
      recordFailure(cfg.provider || name, err);
      throw err;
    }
    recordSuccess(cfg.provider || name);
    return res;
  };

  // ------------------------------------------------------------------ non-stream
  if (!stream) {
    const res = await doRequest({ ...baseBody, stream: false });
    const json = await res.json();
    const choice = json.choices?.[0];
    const msg = choice?.message || {};
    const content = typeof msg.content === 'string' ? msg.content : '';
    if (content && onDelta) onDelta(content);
    return {
      content,
      toolCalls: parseToolCalls(msg.tool_calls),
      usage: {
        inputTokens: Number(json.usage?.prompt_tokens || 0),
        outputTokens: Number(json.usage?.completion_tokens || 0),
      },
      finishReason: choice?.finish_reason || null,
    };
  }

  // ------------------------------------------------------------------ stream
  let res;
  try {
    res = await doRequest({ ...baseBody, stream: true, stream_options: { include_usage: true } });
  } catch (err) {
    // Some OpenAI-compatible gateways reject stream_options; retry once without it.
    if (err instanceof ProviderError && err.status === 400 && /stream_options/i.test(err.message)) {
      res = await doRequest({ ...baseBody, stream: true });
    } else {
      throw err;
    }
  }

  let content = '';
  let finishReason = null;
  const usage = { inputTokens: 0, outputTokens: 0 };
  const toolAcc = new Map();

  for await (const data of sseData(res)) {
    if (data === '[DONE]') break;
    let json;
    try {
      json = JSON.parse(data);
    } catch {
      continue;
    }
    if (json.usage) {
      usage.inputTokens = Number(json.usage.prompt_tokens || usage.inputTokens || 0);
      usage.outputTokens = Number(json.usage.completion_tokens || usage.outputTokens || 0);
    }
    const choice = json.choices?.[0];
    if (!choice) continue;
    if (choice.finish_reason) finishReason = choice.finish_reason;
    const delta = choice.delta || {};
    if (typeof delta.content === 'string' && delta.content) {
      content += delta.content;
      if (onDelta) onDelta(delta.content);
    }
    if (Array.isArray(delta.tool_calls)) {
      for (const part of delta.tool_calls) {
        const idx = Number.isInteger(part.index) ? part.index : 0;
        const cur = toolAcc.get(idx) || { id: '', name: '', arguments: '' };
        if (part.id) cur.id = part.id;
        if (part.function?.name) cur.name += part.function.name;
        if (part.function?.arguments) cur.arguments += part.function.arguments;
        toolAcc.set(idx, cur);
      }
    }
  }

  const toolCalls = [...toolAcc.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, tc]) => {
      let args = {};
      try {
        args = tc.arguments ? JSON.parse(tc.arguments) : {};
      } catch {
        args = { __invalidJson: String(tc.arguments || '').slice(0, 200) };
      }
      return { id: tc.id || `call_${Math.random().toString(36).slice(2, 10)}`, name: tc.name, arguments: args };
    })
    .filter((tc) => tc.name);

  return { content, toolCalls, usage, finishReason };
}

function isReady(cfg) {
  return Boolean(cfg.apiKey && cfg.model && cfg.baseUrl);
}

module.exports = { name, chat, isReady };
