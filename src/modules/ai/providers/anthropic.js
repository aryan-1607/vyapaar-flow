// Anthropic Messages API provider (streaming + non-streaming, prompt caching on the system block).
const { sseData, parseErrorBody, ProviderError } = require('./sse');

const name = 'anthropic';

function toAnthropicBody({ model, messages, tools, toolChoice, temperature, maxTokens }) {
  const systemParts = [];
  const out = [];
  const push = (role, blocks) => {
    const last = out[out.length - 1];
    if (last && last.role === role) {
      last.content.push(...blocks);
    } else {
      out.push({ role, content: [...blocks] });
    }
  };
  for (const m of messages) {
    if (m.role === 'system') {
      if (m.content) systemParts.push(m.content);
      continue;
    }
    if (m.role === 'user') {
      push('user', [{ type: 'text', text: m.content || ' ' }]);
    } else if (m.role === 'assistant') {
      const blocks = [];
      if (m.content) blocks.push({ type: 'text', text: m.content });
      for (const tc of m.toolCalls || []) {
        blocks.push({ type: 'tool_use', id: tc.id, name: tc.name, input: tc.arguments || {} });
      }
      if (!blocks.length) blocks.push({ type: 'text', text: ' ' });
      push('assistant', blocks);
    } else if (m.role === 'tool') {
      push('user', [{ type: 'tool_result', tool_use_id: m.toolCallId, content: m.content }]);
    }
  }
  const body = {
    model,
    max_tokens: maxTokens,
    temperature,
    messages: out,
  };
  if (systemParts.length) {
    body.system = [{ type: 'text', text: systemParts.join('\n\n'), cache_control: { type: 'ephemeral' } }];
  }
  if (tools?.length) {
    body.tools = tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters }));
    if (toolChoice === 'none') body.tool_choice = { type: 'none' };
  }
  return body;
}

async function chat({ cfg, model, messages, tools, toolChoice = 'auto', temperature = 0.1, maxTokens = 700, signal, stream = false, onDelta }) {
  const base = String(cfg.baseUrl || 'https://api.anthropic.com').replace(/\/+$/, '');
  const url = base.endsWith('/v1') ? `${base}/messages` : `${base}/v1/messages`;
  const body = toAnthropicBody({ model, messages, tools, toolChoice, temperature, maxTokens });
  const headers = {
    'Content-Type': 'application/json',
    'x-api-key': cfg.apiKey,
    'anthropic-version': '2023-06-01',
  };

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({ ...body, stream: Boolean(stream) }),
    signal,
  });
  if (!res.ok) {
    let text = '';
    try {
      text = await res.text();
    } catch {
      // ignore
    }
    throw new ProviderError(parseErrorBody(text) || `Provider returned HTTP ${res.status}`, {
      code: res.status === 401 || res.status === 403 ? 'PROVIDER_AUTH' : `PROVIDER_HTTP_${res.status}`,
      status: res.status,
      retryable: res.status === 429 || res.status >= 500,
    });
  }

  if (!stream) {
    const json = await res.json();
    let content = '';
    const toolCalls = [];
    for (const block of json.content || []) {
      if (block.type === 'text') content += block.text || '';
      if (block.type === 'tool_use') toolCalls.push({ id: block.id, name: block.name, arguments: block.input || {} });
    }
    if (content && onDelta) onDelta(content);
    return {
      content,
      toolCalls,
      usage: { inputTokens: Number(json.usage?.input_tokens || 0), outputTokens: Number(json.usage?.output_tokens || 0) },
      finishReason: json.stop_reason || null,
    };
  }

  let content = '';
  const usage = { inputTokens: 0, outputTokens: 0 };
  let finishReason = null;
  const blocks = new Map();
  for await (const data of sseData(res)) {
    if (data === '[DONE]') break;
    let json;
    try {
      json = JSON.parse(data);
    } catch {
      continue;
    }
    const type = json.type;
    if (type === 'message_start') {
      usage.inputTokens = Number(json.message?.usage?.input_tokens || 0);
    } else if (type === 'content_block_start') {
      blocks.set(json.index, { ...json.content_block, partial: '' });
    } else if (type === 'content_block_delta') {
      const b = blocks.get(json.index);
      if (!b) continue;
      if (json.delta?.type === 'text_delta' && json.delta.text) {
        content += json.delta.text;
        if (onDelta) onDelta(json.delta.text);
      } else if (json.delta?.type === 'input_json_delta') {
        b.partial += json.delta.partial_json || '';
      }
    } else if (type === 'message_delta') {
      if (json.delta?.stop_reason) finishReason = json.delta.stop_reason;
      if (json.usage?.output_tokens) usage.outputTokens = Number(json.usage.output_tokens || 0);
    }
  }
  const toolCalls = [];
  for (const b of [...blocks.entries()].sort((a, c) => a[0] - c[0]).map((e) => e[1])) {
    if (b.type !== 'tool_use') continue;
    let args = b.input || {};
    if (b.partial) {
      try {
        args = JSON.parse(b.partial);
      } catch {
        args = { __invalidJson: b.partial.slice(0, 200) };
      }
    }
    toolCalls.push({ id: b.id, name: b.name, arguments: args });
  }
  return { content, toolCalls, usage, finishReason };
}

function isReady(cfg) {
  return Boolean(cfg.apiKey && cfg.model && cfg.baseUrl);
}

module.exports = { name, chat, isReady };
