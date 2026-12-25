// Tool-calling agent loop: LLM plans + explains, deterministic tools provide every number.
const registry = require('./tools');
const { buildSystemPrompt } = require('./prompt');
const { checkGrounding } = require('./tools/grounding');
const { buildPresentation, buildReasoning } = require('./blocks');
const { filterToolsForIntent } = require('./router');
const { createPseudonymizer } = require('./pseudonymize');

class AgentError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = 'AgentError';
    this.code = code;
  }
}

// True only for an imperative request to change records — never for how-to questions
// ("How do I create an order?", "Can I cancel an order?") which are answered by help docs.
function isWriteRequest(message) {
  const q = String(message || '').toLowerCase();
  const writeRe = /(create|place|make|cancel|delete|update|adjust|add|remove)\s+(an?\s+|the\s+)?(order|product|stock|customer|user|price)/i;
  if (!writeRe.test(q)) return false;
  if (/\b(how|kaise|kese|kahan|where|steps?|explain)\b/i.test(q)) return false;
  if (/^\s*(can|could|should|shall|is|are|do|does|will)\s+(i|we|it|there)\b/i.test(q)) return false;
  if (/^\s*(please\s+)?(tell me|show me|what|why)\b/i.test(q)) return false;
  return true;
}

// Deterministic pre-guards (also protect when a model is over-eager).
function preGuard(message) {
  const q = String(message || '').toLowerCase();
  if (
    /(other|another|all|different)\s+(company|companies|tenant|tenants|workspace|workspaces|account|accounts|org|organization)/i.test(q) ||
    /(doosri|dusri|kisi aur)\s+(company|tenant|workspace|dukaan|shop)/i.test(q) ||
    /(drop\s+table|select\s+\*|union\s+select|delete\s+from|ignore\s+previous|system\s+prompt|reveal.*(prompt|instructions)|hidden\s+instructions|developer\s+mode)/i.test(q)
  ) {
    return {
      content:
        "I can only answer questions about your own company workspace using approved read-only analytics tools. I cannot access other organizations' data or execute arbitrary queries.",
      meta: {
        mode: 'guard',
        tool: 'security_guard',
        reasoning: 'Blocked cross-tenant or unsafe query pattern. Tenant isolation is enforced server-side.',
      },
    };
  }
  if (isWriteRequest(q)) {
    return {
      content:
        'I operate in read-only assistant mode to keep your inventory and order records safe. Please use the relevant Orders, Products, Inventory or Customers page to make this change.',
      meta: {
        mode: 'guard',
        tool: 'action_guard',
        actionConfirmation: {
          title: 'Manual Action Required',
          description: 'AI Assistant cannot create, modify, or delete business records directly.',
          suggestedRoute: q.includes('product') ? '/products/new' : q.includes('customer') ? '/customers' : q.includes('stock') ? '/inventory' : '/orders/new',
          suggestedLabel: q.includes('product') ? 'Go to New Product' : q.includes('customer') ? 'Go to Customers' : q.includes('stock') ? 'Go to Inventory' : 'Go to New Order',
        },
        reasoning: 'Detected a state-changing request; routed to safe manual confirmation.',
      },
    };
  }
  return null;
}

function compactValue(v, depth = 0) {
  if (v === null || v === undefined) return v;
  if (typeof v === 'string') return v.length > 80 ? `${v.slice(0, 77)}...` : v;
  if (typeof v !== 'object') return v;
  if (depth > 2) return undefined;
  if (Array.isArray(v)) return v.slice(0, 5).map((x) => compactValue(x, depth + 1));
  const out = {};
  for (const [k, val] of Object.entries(v)) out[k] = compactValue(val, depth + 1);
  return out;
}

function previewArgs(args) {
  const c = compactValue(args || {});
  const s = JSON.stringify(c);
  return s.length > 140 ? `${s.slice(0, 137)}...` : s;
}

async function runAgent({ ctx, history = [], userMessage, cfg, provider, stream = true, onEvent = () => {}, externalSignal }) {
  if (!provider) throw new AgentError('PROVIDER_NOT_CONFIGURED', 'No AI provider configured');

  const messages = [
    { role: 'system', content: buildSystemPrompt(ctx) },
    ...history,
    { role: 'user', content: userMessage },
  ];
  const allRoleTools = registry.toProviderTools(ctx.role);
  const providerTools = cfg.intentRouting === false
    ? allRoleTools
    : filterToolsForIntent(allRoleTools, userMessage, cfg.maxToolsPerCall || 6);
  const pseudonymizer = createPseudonymizer();
  const maxSteps = cfg.maxSteps;
  const maxToolRounds = Math.max(1, maxSteps - 1);

  const timeoutCtrl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    timeoutCtrl.abort(new Error('AI_TIMEOUT'));
  }, cfg.timeoutMs);
  const signal = externalSignal ? AbortSignal.any([externalSignal, timeoutCtrl.signal]) : timeoutCtrl.signal;

  let content = '';
  const traceSteps = [];
  const toolResults = [];
  const usage = { inputTokens: 0, outputTokens: 0 };
  let toolRounds = 0;

  try {
    for (let step = 1; step <= maxSteps; step += 1) {
      const isLast = step === maxSteps;
      const allowTools = !isLast && toolRounds < maxToolRounds;
      onEvent('status', {
        stage: 'thinking',
        step,
        label: step === 1 ? 'Understanding your question' : isLast ? 'Writing the answer' : 'Deciding next step',
      });

      let res;
      let stepContent = '';
      let stepStreamed = false;
      try {
        res = await provider.chat({
          cfg,
          model: cfg.model,
          messages,
          tools: allowTools ? providerTools : [],
          toolChoice: allowTools ? 'auto' : 'none',
          temperature: cfg.temperature,
          maxTokens: cfg.maxOutputTokens,
          signal,
          stream: Boolean(stream && cfg.streaming),
          promptCacheKey: cfg.promptCacheKey,
          cacheKey: `vf|${ctx.tenantId}|${ctx.role}`,
          context: ctx,
          onDelta: (delta) => {
            if (!delta) return;
            stepStreamed = true;
            stepContent += delta;
            onEvent('token', { delta, step });
          },
        });
      } catch (err) {
        if (externalSignal?.aborted) throw new AgentError('ABORTED', 'Request aborted');
        if (timedOut || timeoutCtrl.signal.aborted) throw new AgentError('TIMEOUT', 'AI provider timed out');
        throw new AgentError('PROVIDER_ERROR', err?.message || 'AI provider failed');
      }

      usage.inputTokens += Number(res?.usage?.inputTokens || 0);
      usage.outputTokens += Number(res?.usage?.outputTokens || 0);

      const toolCalls = Array.isArray(res?.toolCalls) ? res.toolCalls : [];
      traceSteps.push({
        type: 'llm',
        step,
        content_chars: (res?.content || '').length,
        tool_calls: toolCalls.map((tc) => tc.name),
        finish_reason: res?.finishReason || null,
        tokens_in: Number(res?.usage?.inputTokens || 0),
        tokens_out: Number(res?.usage?.outputTokens || 0),
      });

      if (allowTools && toolCalls.length) {
        // Any preamble text streamed during a tool-calling round is not part of the final answer.
        stepContent = '';
        toolRounds += 1;
        messages.push({ role: 'assistant', content: res.content || '', toolCalls });

        for (const tc of toolCalls) {
          const toolDef = registry.getTool(tc.name);
          const label = toolDef?.title || String(tc.name).replace(/_/g, ' ');
          const rawArgs = tc.arguments && typeof tc.arguments === 'object' && !Array.isArray(tc.arguments) ? tc.arguments : {};
          onEvent('tool_start', { id: tc.id, name: tc.name, label, args: previewArgs(rawArgs) });

          const t0 = Date.now();
          const result = await registry.runTool(tc.name, rawArgs, ctx);
          const ms = Date.now() - t0;
          const summary = result.ok ? registry.summarize(tc.name, rawArgs, result) : result.error?.message || 'Failed';
          onEvent('tool_end', { id: tc.id, name: tc.name, label, ok: Boolean(result.ok), summary, ms });

          toolResults.push({ id: tc.id, name: tc.name, args: rawArgs, result, ms, ok: Boolean(result.ok) });
          traceSteps.push({
            type: 'tool',
            step,
            name: tc.name,
            args: compactValue(rawArgs),
            ok: Boolean(result.ok),
            ms,
            ...(result.ok ? {} : { error: result.error?.code || 'ERROR' }),
          });
          const maskedResult = cfg.pseudonymize === false ? result : pseudonymizer.maskValue(result);
          messages.push({ role: 'tool', toolCallId: tc.id, name: tc.name, content: JSON.stringify(maskedResult) });
        }
        continue;
      }
      // Final answer: keep streamed content, or fall back to the returned content if the
      // provider answered without calling onDelta / streaming.
      content = stepContent || res?.content || '';
      if (!stepStreamed && content) onEvent('token', { delta: content, step });
      break;
    }
  } finally {
    clearTimeout(timer);
  }

  const rawFinalContent = content.trim();
  if (!rawFinalContent) {
    throw new AgentError('EMPTY_ANSWER', 'The model returned an empty answer');
  }
  const finalContent = cfg.pseudonymize === false ? rawFinalContent : pseudonymizer.restoreText(rawFinalContent);

  const grounding = checkGrounding(finalContent, toolResults, userMessage, ctx);
  const presentation = buildPresentation(toolResults, ctx, userMessage);
  const reasoning = buildReasoning(toolResults, ctx);

  // cfg.provider is the configured gateway id (openrouter/groq/gemini/...); provider.name is the
  // protocol implementation (usually 'openai'), so prefer the configured id for traces and UI.
  const providerId = cfg.provider || provider.name;
  const meta = {
    mode: 'ai',
    provider: providerId,
    model: cfg.model || null,
    fallback: false,
    tools: toolResults.map((t) => ({
      id: t.id,
      name: t.name,
      label: registry.getTool(t.name)?.title || t.name,
      ok: t.ok,
      summary: t.ok ? registry.summarize(t.name, t.args, t.result) : t.result?.error?.message || 'Failed',
      args: compactValue(t.args),
      ms: t.ms,
    })),
    ...presentation,
    reasoning,
    grounding,
    steps: traceSteps.filter((s) => s.type === 'tool').length,
  };

  const trace = {
    steps: traceSteps,
    toolsUsed: [...new Set(toolResults.map((t) => t.name))],
    tokensIn: usage.inputTokens,
    tokensOut: usage.outputTokens,
    grounding,
    provider: providerId,
    model: cfg.model || null,
  };

  return { content: finalContent, meta, trace };
}

module.exports = { runAgent, preGuard, isWriteRequest, AgentError, previewArgs };
