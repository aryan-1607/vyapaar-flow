#!/usr/bin/env node
// Connectivity check for the configured AI provider(s).
//
//   npm run ai:check                 # show resolved provider chain + run a tiny tool-call test
//   npm run ai:check -- --models     # list models (free + tool-capable for OpenRouter)
//   npm run ai:check -- --models --provider=groq
//   npm run ai:check -- --provider=gemini
//
// Uses the same env configuration as the app (AI_PROVIDER, AI_MODEL_<PROVIDER>, AI_MODEL,
// <PROVIDER>_API_KEY, AI_FALLBACK_PROVIDERS). Never prints full API keys.
require('dotenv').config();

const { getProviderChain, isAiEnabled } = require('../src/modules/ai/config');

const args = process.argv.slice(2);
const listModels = args.includes('--models');
const onlyArg = args.find((a) => a.startsWith('--provider='));
const onlyProvider = onlyArg ? onlyArg.split('=')[1].trim().toLowerCase() : '';
const help = args.includes('--help') || args.includes('-h');

function mask(key) {
  const s = String(key || '');
  if (!s) return '(no key)';
  if (s.length <= 8) return `***(${s.length} chars)`;
  return `${s.slice(0, 3)}...${s.slice(-3)} (${s.length} chars)`;
}

function isAnthropic(provider) {
  return provider === 'anthropic';
}

async function fetchJson(url, options, timeoutMs = 20000) {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // keep raw text for error messages
  }
  return { res, json, text };
}

function errorMessage(json, text) {
  const e = json?.error;
  if (typeof e === 'string') return e;
  if (e?.message) return e.message;
  if (json?.message) return json.message;
  return String(text || '').slice(0, 240) || 'unknown error';
}

const PING_TOOL_OPENAI = {
  type: 'function',
  function: {
    name: 'ping',
    description: 'Connectivity test tool. Call it with value "ok".',
    parameters: {
      type: 'object',
      properties: { value: { type: 'string', description: 'Must be "ok"' } },
      required: ['value'],
    },
  },
};

const PING_TOOL_ANTHROPIC = {
  name: 'ping',
  description: 'Connectivity test tool. Call it with value "ok".',
  input_schema: {
    type: 'object',
    properties: { value: { type: 'string', description: 'Must be "ok"' } },
    required: ['value'],
  },
};

async function checkProvider(p) {
  const started = Date.now();
  try {
    if (isAnthropic(p.provider)) {
      const url = `${p.baseUrl}/v1/messages`;
      const { res, json, text } = await fetchJson(
        url,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': p.apiKey,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model: p.model,
            max_tokens: 64,
            temperature: 0,
            system: 'You are a connectivity check. Call the ping tool with value "ok".',
            messages: [{ role: 'user', content: 'Run the ping tool.' }],
            tools: [PING_TOOL_ANTHROPIC],
          }),
        },
        30000
      );
      const ms = Date.now() - started;
      if (!res.ok) return { ok: false, ms, error: `HTTP ${res.status}: ${errorMessage(json, text)}` };
      const block = (json?.content || []).find((b) => b.type === 'tool_use');
      const textOut = (json?.content || []).filter((b) => b.type === 'text').map((b) => b.text).join(' ').trim();
      return {
        ok: true,
        ms,
        toolCall: block ? `${block.name}(${JSON.stringify(block.input)})` : null,
        text: textOut.slice(0, 80),
        usage: `${json?.usage?.input_tokens || 0} in / ${json?.usage?.output_tokens || 0} out`,
      };
    }

    const url = `${p.baseUrl}/chat/completions`;
    const { res, json, text } = await fetchJson(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${p.apiKey}`,
        },
        body: JSON.stringify({
          model: p.model,
          temperature: 0,
          max_tokens: 80,
          messages: [
            { role: 'system', content: 'You are a connectivity check. Call the ping tool with value "ok".' },
            { role: 'user', content: 'Run the ping tool.' },
          ],
          tools: [PING_TOOL_OPENAI],
          tool_choice: 'auto',
          stream: false,
        }),
      },
      30000
    );
    const ms = Date.now() - started;
    if (!res.ok) return { ok: false, ms, error: `HTTP ${res.status}: ${errorMessage(json, text)}` };
    const choice = json?.choices?.[0];
    const msg = choice?.message || {};
    const tc = Array.isArray(msg.tool_calls) ? msg.tool_calls[0] : null;
    const content = typeof msg.content === 'string' ? msg.content.trim() : '';
    return {
      ok: true,
      ms,
      toolCall: tc ? `${tc.function?.name}(${tc.function?.arguments || ''})` : null,
      text: content.slice(0, 80),
      usage: `${json?.usage?.prompt_tokens || 0} in / ${json?.usage?.completion_tokens || 0} out`,
      finishReason: choice?.finish_reason || null,
    };
  } catch (err) {
    return { ok: false, ms: Date.now() - started, error: err?.name === 'TimeoutError' ? 'timed out' : err?.message || String(err) };
  }
}

function filterModels(provider, items) {
  const out = [];
  for (const m of items || []) {
    const rawName = m.id || m.name || '';
    const id = String(rawName).replace(/^models\//, '');
    if (!id) continue;
    if (provider === 'openrouter') {
      const free = id.endsWith(':free') || (Number(m.pricing?.prompt) === 0 && Number(m.pricing?.completion) === 0);
      const tools = Array.isArray(m.supported_parameters) ? m.supported_parameters.includes('tools') : true;
      if (!free || !tools) continue;
      out.push(id);
    } else if (provider === 'groq') {
      if (m.active === false) continue;
      if (/whisper|tts|guard|embed|moderation/i.test(id)) continue;
      out.push(m.context_window ? `${id}  (ctx ${m.context_window})` : id);
    } else if (provider === 'gemini') {
      const methods = Array.isArray(m.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
      if (methods.length && !methods.includes('generateContent')) continue;
      if (/embedding|aqa|tts|imagen|veo|learnlm/i.test(id)) continue;
      out.push(id);
    } else {
      out.push(id);
    }
  }
  return [...new Set(out)].sort();
}

async function listModelsFor(p) {
  try {
    const url = isAnthropic(p.provider) ? `${p.baseUrl}/v1/models` : `${p.baseUrl}/models`;
    const headers = isAnthropic(p.provider)
      ? { 'x-api-key': p.apiKey, 'anthropic-version': '2023-06-01' }
      : { Authorization: `Bearer ${p.apiKey}` };
    const { res, json, text } = await fetchJson(url, { headers }, 20000);
    if (!res.ok) {
      console.log(`  ! ${p.provider}: HTTP ${res.status}: ${errorMessage(json, text)}`);
      return false;
    }
    const items = Array.isArray(json?.data) ? json.data : Array.isArray(json?.models) ? json.models : [];
    const models = filterModels(p.provider, items);
    console.log(`  ${p.provider}: ${models.length} matching model(s)`);
    const cap = p.provider === 'openrouter' ? 40 : 60;
    for (const id of models.slice(0, cap)) console.log(`    - ${id}`);
    if (models.length > cap) console.log(`    ... and ${models.length - cap} more`);
    if (!models.length) {
      console.log(
        p.provider === 'openrouter'
          ? '    (no free tool-capable models returned right now; check https://openrouter.ai/models?max_price=0&supported_parameters=tools)'
          : '    (no models returned by the provider)'
      );
    }
    return true;
  } catch (err) {
    console.log(`  ! ${p.provider}: ${err?.name === 'TimeoutError' ? 'timed out' : err?.message || err}`);
    return false;
  }
}

async function main() {
  if (help) {
    console.log('Usage: npm run ai:check [-- --models] [--provider=groq|gemini|openrouter|...]');
    console.log('Reads AI_* settings from .env. Set AI_PROVIDER (or keys + AI_MODEL_<PROVIDER>).');
    return;
  }

  const chain = getProviderChain();
  console.log(`AI_ENABLED=${isAiEnabled()}`);
  console.log(`Provider chain: ${chain.length ? chain.map((p) => `${p.provider} (${p.model || 'no model'})`).join(' -> ') : '(none configured - legacy rule engine)'}`);
  if (onlyProvider) {
    console.log(`Filter: only ${onlyProvider}`);
  }
  if (!chain.length) {
    console.log('\nAdd at least one provider key and model to .env, for example:');
    console.log('  AI_PROVIDER=gemini');
    console.log('  GEMINI_API_KEY=...');
    console.log('  AI_MODEL=gemini-2.0-flash');
    process.exitCode = 1;
    return;
  }

  const selected = onlyProvider ? chain.filter((p) => p.provider === onlyProvider) : chain;
  if (!selected.length) {
    console.log(`\n${onlyProvider} is not in the current chain. Set AI_PROVIDER=${onlyProvider}, its key and AI_MODEL (or AI_MODEL_${onlyProvider.toUpperCase()}).`);
    process.exitCode = 1;
    return;
  }

  console.log('');
  for (const p of selected) {
    const keyStatus = p.apiKey ? 'configured' : '(none)';
    console.log(`${p.provider}: model=${p.model || '(none)'} base=${p.baseUrl || '(none)'} key=${keyStatus}`);
  }

  if (selected.length === 1 && selected[0].provider === 'heuristic') {
    console.log('\nheuristic is the offline deterministic planner (no API key or network needed).');
    console.log('Set AI_PROVIDER + a provider key + model in .env to use a real LLM.');
    return;
  }

  if (listModels) {
    console.log('\nModels:');
    let anyOk = false;
    for (const p of selected) {
      if (p.provider === 'heuristic') {
        console.log('  - heuristic: offline planner, not a hosted provider');
        continue;
      }
      if (!p.apiKey && p.provider !== 'ollama') {
        console.log(`  ! ${p.provider}: no API key`);
        continue;
      }
      // eslint-disable-next-line no-await-in-loop
      if (await listModelsFor(p)) anyOk = true;
    }
    if (!anyOk) process.exitCode = 1;
    return;
  }

  console.log('\nTool-calling connectivity test:');
  let anyOk = false;
  for (const p of selected) {
    if (p.provider === 'heuristic') {
      console.log('  SKIP heuristic: offline planner, not a hosted provider');
      continue;
    }
    // eslint-disable-next-line no-await-in-loop
    const r = await checkProvider(p);
    if (r.ok) {
      anyOk = true;
      console.log(`  OK   ${p.provider} / ${p.model} - ${r.ms} ms - ${r.usage}`);
      if (r.toolCall) console.log(`       tool call works: ${r.toolCall}`);
      else {
        console.log(`       connected, but the model did not call the test tool${r.text ? ` (replied: "${r.text}")` : ''}`);
        console.log('       -> pick a tool-capable model (run with --models to list candidates); otherwise the agent cannot fetch data.');
      }
    } else {
      console.log(`  FAIL ${p.provider} / ${p.model} - ${r.ms} ms - ${r.error}`);
    }
  }
  if (!anyOk) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
