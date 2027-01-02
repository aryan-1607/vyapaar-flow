import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  BarChart3,
  BookOpen,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  Languages,
  Loader2,
  MessageSquarePlus,
  Pencil,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Square,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { aiApi } from '../../api/endpoints';
import { streamChat } from '../../api/aiStream';
import { useAuth } from '../../auth/AuthContext';
import { useI18n } from '../../i18n/I18nContext';
import { useDebounce } from '../../hooks/useDebounce';
import { getErrorMessage } from '../../utils/errors';
import { buildSuggestedPrompts, fallbackReasonLabel, formatChartValue } from '../../utils/ai';
import { PageHeader } from '../../components/PageHeader';
import { Spinner } from '../../components/Spinner';
import { ConfirmDialog } from '../../components/ConfirmDialog';

function normalizeMeta(meta) {
  if (!meta) return {};
  if (typeof meta === 'string') {
    try {
      return JSON.parse(meta);
    } catch {
      return {};
    }
  }
  return meta;
}

function normalizeMessage(m) {
  return { ...m, meta: normalizeMeta(m.meta) };
}

function renderInlineBold(text) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={i} className="font-semibold">{part.slice(2, -2)}</strong>;
    }
    return part;
  });
}

function modeBadge(meta) {
  if (!meta) return null;
  if (meta.mode === 'guard') {
    return { label: 'Safety check', cls: 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300' };
  }
  if (meta.fallback) {
    return { label: 'Built-in assistant (fallback)', cls: 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300' };
  }
  if (meta.mode === 'legacy') {
    return { label: 'Built-in assistant', cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300' };
  }
  if (meta.mode === 'ai') {
    return { label: 'Vyapaar-saathi', cls: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300' };
  }
  return null;
}

function ToolChip({ tool }) {
  const running = tool.running;
  const failed = !running && tool.ok === false;
  return (
    <span
      title={[tool.summary, tool.ms != null ? `${tool.ms} ms` : null].filter(Boolean).join(' · ')}
      className={`inline-flex max-w-full items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
        failed
          ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300'
          : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
      }`}
    >
      {running ? (
        <Loader2 className="h-3 w-3 flex-none animate-spin text-indigo-500" />
      ) : failed ? (
        <AlertCircle className="h-3 w-3 flex-none text-red-500" />
      ) : (
        <CheckCircle2 className="h-3 w-3 flex-none text-emerald-500" />
      )}
      <Wrench className="hidden h-3 w-3 flex-none text-slate-400 sm:block" />
      <span className="truncate">{tool.label || tool.name}</span>
      {tool.summary && !running && (
        <span className="hidden max-w-[14rem] truncate text-slate-400 dark:text-slate-500 sm:inline">· {tool.summary}</span>
      )}
    </span>
  );
}

function ChartBars({ chart, currency }) {
  const data = Array.isArray(chart?.data) ? chart.data : [];
  if (!data.length) return null;
  const max = Math.max(...data.map((d) => Math.abs(Number(d.value) || 0)), 1);
  return (
    <div className="mt-3 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
      <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
        <BarChart3 className="h-3.5 w-3.5" />
        {chart.title || 'Chart'}
      </p>
      <div className="space-y-2">
        {data.map((d, i) => {
          const val = Number(d.value) || 0;
          const pct = Math.max(2, Math.round((Math.abs(val) / max) * 100));
          return (
            <div key={i} className="grid grid-cols-[minmax(0,8.5rem)_1fr_auto] items-center gap-2 text-xs">
              <span className="truncate text-slate-600 dark:text-slate-400" title={d.label}>
                {d.label}
              </span>
              <div className="h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div className="h-full rounded-full bg-indigo-500" style={{ width: `${pct}%` }} />
              </div>
              <span className="font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                {formatChartValue(val, chart.money, currency)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DataTable({ table }) {
  if (!table?.rows?.length) return null;
  return (
    <div className="mt-2 overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <table className="min-w-full divide-y divide-slate-200 text-left text-xs dark:divide-slate-800">
        <thead className="bg-slate-50 font-semibold text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
          <tr>
            {(table.columns || []).map((col, idx) => (
              <th key={idx} className="whitespace-nowrap px-3 py-2">
                {col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {table.rows.map((row, rIdx) => (
            <tr key={rIdx}>
              {row.map((cell, cIdx) => (
                <td key={cIdx} className="whitespace-nowrap px-3 py-1.5 text-slate-700 dark:text-slate-300">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Citations({ citations }) {
  if (!citations?.length) return null;
  return (
    <div className="mt-3 space-y-1.5">
      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
        <BookOpen className="h-3.5 w-3.5" />
        Sources
      </p>
      {citations.map((c, i) => (
        <div
          key={i}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-800 dark:text-slate-200">{c.title}</span>
            {c.type && (
              <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                {c.type}
              </span>
            )}
          </div>
          {c.snippet && <p className="mt-1 leading-relaxed text-slate-500 dark:text-slate-400">{c.snippet}</p>}
        </div>
      ))}
    </div>
  );
}

function AssistantMessage({
  m,
  streaming,
  quotaExceeded,
  expandedReasoning,
  expandedData,
  onToggleReasoning,
  onToggleData,
  onFeedback,
  onRegenerate,
  onFollowUp,
}) {
  const meta = m.meta || {};
  const badge = modeBadge(meta);
  const liveTools = m.liveTools || [];
  const persistedTools = Array.isArray(meta.tools) ? meta.tools : [];
  const tools = liveTools.length ? liveTools : persistedTools;
  const hasContent = Boolean(String(m.content || '').trim());
  const tableRows = meta.table?.rows?.length || 0;
  const showData = Boolean(expandedData[m.id]);
  const reasoningOpen = Boolean(expandedReasoning[m.id]);
  const grounding = meta.grounding;
  const canRegenerate = !streaming && !m.streaming && !m.error && m.role === 'assistant';

  return (
    <div className="flex justify-start">
      <div className="max-w-[92%] rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-800 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-200 sm:max-w-[85%]">
        {/* Header badges */}
        {(badge || m.aborted) && (
          <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
            {badge && (
              <span className={`rounded-full px-2 py-0.5 font-semibold ${badge.cls}`}>{badge.label}</span>
            )}
            {m.aborted && (
              <span className="rounded-full bg-slate-200 px-2 py-0.5 font-medium text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                Stopped
              </span>
            )}
          </div>
        )}

        {/* Fallback explanation */}
        {meta.fallback && (
          <p className="mb-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
            {fallbackReasonLabel(meta.fallbackReason)}
          </p>
        )}

        {/* Answer text */}
        {hasContent && <p className="whitespace-pre-wrap leading-relaxed">{renderInlineBold(m.content)}</p>}

        {/* Streaming status / progress */}
        {m.streaming && (
          <div className="mt-1 space-y-2">
            {!hasContent && (
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <Spinner size="sm" />
                <span>{m.statusLabel || 'Analyzing your workspace data...'}</span>
              </div>
            )}
            {hasContent && m.statusLabel && (
              <div className="flex items-center gap-2 text-[11px] text-slate-400 dark:text-slate-500">
                <Loader2 className="h-3 w-3 animate-spin" />
                <span>{m.statusLabel}</span>
              </div>
            )}
            {m.fallbackNotice && (
              <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                {m.fallbackNotice.message || fallbackReasonLabel(m.fallbackNotice.reason)}
              </p>
            )}
          </div>
        )}

        {/* Error state with retry */}
        {m.error && (
          <div className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 flex-none" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">Could not get an answer</p>
                <p className="mt-0.5">{m.error.message}</p>
                <button
                  type="button"
                  onClick={() => onRegenerate(m)}
                  disabled={streaming}
                  className="btn-secondary mt-2 px-2.5 py-1 text-[11px]"
                >
                  <RotateCcw className="h-3 w-3" />
                  Try again
                </button>
              </div>
            </div>
          </div>
        )}

        {/* KPI cards */}
        {meta.cards?.length > 0 && (
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {meta.cards.map((card, i) => (
              <div
                key={i}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900"
              >
                <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">
                  {card.label}
                </p>
                <p className="mt-0.5 break-words text-sm font-bold text-slate-900 dark:text-slate-100">{card.value}</p>
              </div>
            ))}
          </div>
        )}

        {/* Bar chart */}
        {meta.chart && <ChartBars chart={meta.chart} currency={meta.currency || 'INR'} />}

        {/* Show data toggle + table */}
        {tableRows > 0 && (
          <div className="mt-3">
            <button
              type="button"
              onClick={() => onToggleData(m.id)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition hover:border-indigo-300 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-indigo-500/40 dark:hover:text-indigo-300"
            >
              <Database className="h-3.5 w-3.5" />
              {showData ? 'Hide data' : `Show data (${tableRows} row${tableRows === 1 ? '' : 's'})`}
              {showData ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </button>
            {showData && <DataTable table={meta.table} />}
          </div>
        )}

        {/* Citations */}
        <Citations citations={meta.citations} />

        {/* Safe write-action confirmation card */}
        {meta.actionConfirmation && (
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200">
            <div className="flex items-center gap-1.5 font-semibold">
              <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              {meta.actionConfirmation.title}
            </div>
            <p className="mt-1 text-amber-800 dark:text-amber-300">{meta.actionConfirmation.description}</p>
            {meta.actionConfirmation.suggestedRoute && (
              <Link to={meta.actionConfirmation.suggestedRoute} className="btn-secondary mt-2 px-2.5 py-1 text-xs">
                {meta.actionConfirmation.suggestedLabel}
              </Link>
            )}
          </div>
        )}

        {/* Grounding badge */}
        {grounding && grounding.checked > 0 && (
          <p
            className={`mt-2.5 inline-flex items-center gap-1 text-[10px] font-medium ${
              grounding.ungrounded === 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            <ShieldCheck className="h-3 w-3" />
            {grounding.ungrounded === 0
              ? 'Numbers verified against workspace data'
              : `${grounding.ungrounded} number(s) could not be verified`}
          </p>
        )}

        {/* Feedback + regenerate */}
        {!m.streaming && !m.error && (m.id || canRegenerate) && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1 border-t border-slate-200/70 pt-2 dark:border-slate-800">
            {m.id && !String(m.id).startsWith('pending-') && (
              <>
                <button
                  type="button"
                  onClick={() => onFeedback(m, 'up')}
                  aria-label="Helpful answer"
                  title="Helpful"
                  className={`rounded-md p-1 transition ${
                    m.feedback === 'up'
                      ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400'
                      : 'text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-300'
                  }`}
                >
                  <ThumbsUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onFeedback(m, 'down')}
                  aria-label="Not helpful answer"
                  title="Not helpful"
                  className={`rounded-md p-1 transition ${
                    m.feedback === 'down'
                      ? 'bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-400'
                      : 'text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-300'
                  }`}
                >
                  <ThumbsDown className="h-3.5 w-3.5" />
                </button>
                {m.feedback && (
                  <span className="mr-1 text-[10px] text-slate-400 dark:text-slate-500">Thanks for the feedback</span>
                )}
              </>
            )}
            {canRegenerate && (
              <button
                type="button"
                onClick={() => onRegenerate(m)}
                disabled={streaming || quotaExceeded}
                className="ml-auto inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-300"
              >
                <RotateCcw className="h-3 w-3" />
                Regenerate
              </button>
            )}
          </div>
        )}

        {/* Follow-up suggestions */}
        {!m.streaming && !m.error && meta.followUps?.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {meta.followUps.map((f) => (
              <button
                key={f}
                type="button"
                disabled={streaming || quotaExceeded}
                onClick={() => onFollowUp(f)}
                className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-indigo-500/40 dark:hover:bg-indigo-500/15 dark:hover:text-indigo-300"
              >
                {f}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function AiChat() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { isHindi } = useI18n();
  const [activeConvId, setActiveConvId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [expandedReasoning, setExpandedReasoning] = useState({});
  const [expandedData, setExpandedData] = useState({});
  const [streaming, setStreaming] = useState(false);
  const [promptLang, setPromptLang] = useState('en');
  const [convSearch, setConvSearch] = useState('');
  const [renamingId, setRenamingId] = useState(null);
  const [renameValue, setRenameValue] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const bottomRef = useRef(null);
  const abortRef = useRef(null);
  const streamingRef = useRef(false);

  const debouncedSearch = useDebounce(convSearch, 300);

  useEffect(() => {
    document.title = 'AI Assistant — VyaparFlow';
  }, []);

  useEffect(
    () => () => {
      abortRef.current?.abort();
    },
    []
  );

  const usageQuery = useQuery({
    queryKey: ['ai-usage'],
    queryFn: aiApi.usage,
  });

  const convListQuery = useQuery({
    queryKey: ['ai-conversations', debouncedSearch],
    queryFn: () => aiApi.conversations(debouncedSearch),
  });

  const usage = usageQuery.data;
  const quotaExceeded = Boolean(usage && usage.limit > 0 && usage.used >= usage.limit);
  const usagePct = usage && usage.limit > 0 ? Math.min(100, Math.round((usage.used / usage.limit) * 100)) : 0;

  const updateMessage = (id, updater) => {
    setMessages((prev) => prev.map((m) => (m.id === id ? updater(m) : m)));
  };

  const loadConversation = async (id) => {
    if (streamingRef.current) return;
    setActiveConvId(id);
    try {
      const conv = await aiApi.conversation(id);
      setMessages((conv.messages || []).map(normalizeMessage));
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const startNewChat = () => {
    if (streamingRef.current) return;
    setActiveConvId(null);
    setMessages([]);
    setInput('');
  };

  const deleteConvMutation = useMutation({
    mutationFn: (id) => aiApi.deleteConversation(id),
    onSuccess: (_res, id) => {
      queryClient.invalidateQueries({ queryKey: ['ai-conversations'] });
      setDeleteTarget(null);
      if (activeConvId === id) startNewChat();
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const renameConvMutation = useMutation({
    mutationFn: ({ id, title }) => aiApi.renameConversation(id, title),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ai-conversations'] });
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const feedbackMutation = useMutation({
    mutationFn: ({ id, rating }) => aiApi.feedback(id, { rating, comment: null }),
    onError: (err, vars) => {
      setMessages((prev) => prev.map((m) => (m.id === vars.id ? { ...m, feedback: vars.prevRating } : m)));
      toast.error(getErrorMessage(err));
    },
  });

  const handleFeedback = (msg, rating) => {
    if (!msg.id || String(msg.id).startsWith('pending-')) return;
    const prevRating = msg.feedback || null;
    const nextRating = prevRating === rating ? null : rating;
    setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, feedback: nextRating } : m)));
    feedbackMutation.mutate({ id: msg.id, rating: nextRating, prevRating });
  };

  const sendText = async (text, { appendUser = true } = {}) => {
    const clean = String(text ?? '').trim();
    if (!clean || streamingRef.current) return;
    if (quotaExceeded) {
      toast.error('Monthly AI query limit reached. Upgrade your plan to continue.');
      return;
    }
    setInput('');
    const stamp = Date.now();
    const userId = `pending-user-${stamp}`;
    const assistantId = `pending-assistant-${stamp}`;
    const nowIso = new Date().toISOString();
    const placeholder = {
      id: assistantId,
      role: 'assistant',
      content: '',
      meta: {},
      streaming: true,
      liveTools: [],
      statusLabel: 'Connecting…',
      created_at: nowIso,
    };
    setMessages((prev) => [
      ...prev,
      ...(appendUser ? [{ id: userId, role: 'user', content: clean, meta: {}, created_at: nowIso }] : []),
      placeholder,
    ]);

    streamingRef.current = true;
    setStreaming(true);
    const ac = new AbortController();
    abortRef.current = ac;
    let done = false;
    let gotError = false;

    try {
      await streamChat({
        conversationId: activeConvId,
        message: clean,
        signal: ac.signal,
        onEvent: (event, payload) => {
          if (event === 'meta') {
            if (payload?.conversationId) setActiveConvId(payload.conversationId);
            if (payload?.userMessage && appendUser) {
              setMessages((prev) => prev.map((m) => (m.id === userId ? normalizeMessage(payload.userMessage) : m)));
            }
          } else if (event === 'status') {
            updateMessage(assistantId, (m) => ({ ...m, statusLabel: payload?.label || 'Working…' }));
          } else if (event === 'tool_start') {
            updateMessage(assistantId, (m) => ({
              ...m,
              statusLabel: `Running ${payload?.label || payload?.name || 'tool'}…`,
              liveTools: [
                ...(m.liveTools || []),
                {
                  id: payload?.id || `${payload?.name}-${Date.now()}`,
                  name: payload?.name,
                  label: payload?.label || payload?.name,
                  args: payload?.args,
                  running: true,
                },
              ],
            }));
          } else if (event === 'tool_end') {
            updateMessage(assistantId, (m) => ({
              ...m,
              liveTools: (m.liveTools || []).map((t) =>
                t.id === payload?.id || (!t.id && t.name === payload?.name)
                  ? { ...t, running: false, ok: payload?.ok, summary: payload?.summary, ms: payload?.ms }
                  : t
              ),
            }));
          } else if (event === 'token') {
            const delta = payload?.delta || '';
            if (delta) {
              updateMessage(assistantId, (m) => ({
                ...m,
                content: (m.content || '') + delta,
                statusLabel: null,
              }));
            }
          } else if (event === 'fallback') {
            updateMessage(assistantId, (m) => ({
              ...m,
              statusLabel: payload?.message || 'Using built-in assistant…',
              fallbackNotice: { reason: payload?.reason, message: payload?.message },
            }));
          } else if (event === 'done') {
            done = true;
            if (payload?.usage) {
              queryClient.setQueryData(['ai-usage'], (prev) => ({ ...(prev || {}), ...payload.usage }));
            }
            const am = payload?.assistantMessage;
            if (am) {
              const normalized = { ...normalizeMessage(am), streaming: false, liveTools: [] };
              setMessages((prev) => prev.map((m) => (m.id === assistantId ? normalized : m)));
            } else {
              updateMessage(assistantId, (m) => ({ ...m, streaming: false, statusLabel: null }));
            }
            queryClient.invalidateQueries({ queryKey: ['ai-conversations'] });
            queryClient.invalidateQueries({ queryKey: ['ai-usage'] });
          } else if (event === 'error') {
            gotError = true;
            const err = new Error(payload?.message || 'Something went wrong');
            err.code = payload?.code || 'AI_ERROR';
            updateMessage(assistantId, (m) => ({
              ...m,
              streaming: false,
              statusLabel: null,
              error: { code: err.code, message: getErrorMessage(err) },
            }));
            queryClient.invalidateQueries({ queryKey: ['ai-usage'] });
          }
        },
      });
      if (!done && !gotError) {
        updateMessage(assistantId, (m) => ({ ...m, streaming: false, statusLabel: null }));
      }
    } catch (err) {
      if (err?.code === 'ABORTED' || err?.name === 'AbortError' || ac.signal.aborted) {
        setMessages((prev) => {
          const target = prev.find((m) => m.id === assistantId);
          if (target && !String(target.content || '').trim()) return prev.filter((m) => m.id !== assistantId);
          return prev.map((m) =>
            m.id === assistantId
              ? { ...m, streaming: false, statusLabel: null, aborted: true, meta: { ...(m.meta || {}), mode: 'ai', aborted: true } }
              : m
          );
        });
        queryClient.invalidateQueries({ queryKey: ['ai-conversations'] });
        queryClient.invalidateQueries({ queryKey: ['ai-usage'] });
      } else {
        const message = getErrorMessage(err);
        updateMessage(assistantId, (m) => ({
          ...m,
          streaming: false,
          statusLabel: null,
          error: { code: err?.code || 'AI_ERROR', message },
        }));
        if (['AI_QUOTA_EXCEEDED', 'AI_RATE_LIMITED', 'AI_DISABLED', 'UNAUTHORIZED'].includes(err?.code)) {
          queryClient.invalidateQueries({ queryKey: ['ai-usage'] });
        }
      }
    } finally {
      streamingRef.current = false;
      setStreaming(false);
      abortRef.current = null;
    }
  };

  const handleSend = (textToSend) => {
    const clean = (textToSend ?? input).trim();
    if (!clean || streamingRef.current || quotaExceeded) return;
    sendText(clean, { appendUser: true });
  };

  const handleStop = () => {
    abortRef.current?.abort();
  };

  // Regenerate / retry: resend the user question that produced this assistant message.
  const handleRegenerate = (assistantMsg) => {
    if (streamingRef.current) return;
    const idx = messages.findIndex((m) => m.id === assistantMsg.id);
    if (idx < 0) return;
    let question = '';
    for (let i = idx - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'user') {
        question = messages[i].content;
        break;
      }
    }
    if (!question) return;
    setMessages((prev) => prev.filter((m) => m.id !== assistantMsg.id));
    sendText(question, { appendUser: false });
  };

  const toggleReasoning = (msgId) => {
    setExpandedReasoning((prev) => ({ ...prev, [msgId]: !prev[msgId] }));
  };

  const toggleData = (msgId) => {
    setExpandedData((prev) => ({ ...prev, [msgId]: !prev[msgId] }));
  };

  const startRename = (conv) => {
    setRenamingId(conv.id);
    setRenameValue(conv.title || '');
  };

  const submitRename = (id) => {
    const title = renameValue.trim();
    if (!title) {
      setRenamingId(null);
      return;
    }
    renameConvMutation.mutate({ id, title: title.slice(0, 80) });
    setRenamingId(null);
  };

  const suggestedPrompts = useMemo(() => buildSuggestedPrompts(user?.role, promptLang), [user?.role, promptLang]);
  const conversations = convListQuery.data || [];

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: streaming ? 'auto' : 'smooth' });
  }, [messages, streaming]);

  return (
    <div className="space-y-4">
      <PageHeader
        title={isHindi ? 'AI सहायक' : 'AI Assistant'}
        subtitle={
          isHindi
            ? 'अपनी बिक्री, स्टॉक, रीऑर्डर और ग्राहकों के बारे में सवाल पूछें (केवल पढ़ने योग्य)'
            : 'Ask questions about your sales, stock, reorders, and customers (read-only)'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {usage && (
              <div className="min-w-[190px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        usage.fallbackActive ? 'bg-amber-500' : 'bg-emerald-500'
                      }`}
                    />
                    {usage.fallbackActive ? (isHindi ? 'बिल्ट-इन' : 'Built-in') : 'AI'}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{usage.used}</span>/{usage.limit}{' '}
                    {isHindi ? 'सवाल' : 'queries'}
                  </span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full ${quotaExceeded ? 'bg-red-500' : 'bg-indigo-500'}`}
                    style={{ width: `${usagePct}%` }}
                  />
                </div>
              </div>
            )}
            <button type="button" onClick={startNewChat} disabled={streaming} className="btn-secondary text-xs">
              <MessageSquarePlus className="h-4 w-4" />
              {isHindi ? 'नई चैट' : 'New chat'}
            </button>
          </div>
        }
      />

      {usage?.fallbackActive && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
          <AlertCircle className="mt-0.5 h-4 w-4 flex-none" />
          <p>
            <span className="font-semibold">Built-in assistant mode.</span> {fallbackReasonLabel(usage.fallbackReason)}{' '}
            Answers are still computed from your workspace data.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
        {/* Conversation History Sidebar */}
        <div className="card flex max-h-[640px] flex-col p-3 lg:col-span-1">
          <p className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
            {isHindi ? 'हाल की चैट' : 'Recent Chats'}
          </p>
          <div className="relative mb-2">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={convSearch}
              onChange={(e) => setConvSearch(e.target.value)}
              placeholder={isHindi ? 'चैट खोजें...' : 'Search chats...'}
              aria-label={isHindi ? 'बातचीत खोजें' : 'Search conversations'}
              className="input py-1.5 pl-8 text-xs"
            />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {convListQuery.isLoading ? (
              <div className="flex justify-center py-6">
                <Spinner size="sm" />
              </div>
            ) : !conversations.length ? (
              <p className="px-2 py-4 text-xs text-slate-400 dark:text-slate-500">
                {debouncedSearch
                  ? (isHindi ? 'आपकी खोज से मेल खाने वाली कोई बातचीत नहीं।' : 'No conversations match your search.')
                  : (isHindi ? 'अभी कोई बातचीत नहीं है।' : 'No conversations yet.')}
              </p>
            ) : (
              <div className="space-y-1">
                {conversations.map((c) => (
                  <div
                    key={c.id}
                    className={`group flex items-center justify-between gap-1 rounded-lg px-2.5 py-2 text-xs transition ${
                      activeConvId === c.id
                        ? 'bg-indigo-50 font-semibold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                    }`}
                  >
                    {renamingId === c.id ? (
                      <div className="flex min-w-0 flex-1 items-center gap-1">
                        <input
                          type="text"
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              submitRename(c.id);
                            } else if (e.key === 'Escape') {
                              setRenamingId(null);
                            }
                          }}
                          autoFocus
                          maxLength={80}
                          aria-label="Conversation title"
                          className="input min-w-0 flex-1 px-1.5 py-1 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => submitRename(c.id)}
                          aria-label="Save title"
                          className="rounded p-0.5 text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-500/15"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenamingId(null)}
                          aria-label="Cancel rename"
                          className="rounded p-0.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => loadConversation(c.id)}
                          disabled={streaming}
                          title={c.title}
                          className="min-w-0 flex-1 truncate text-left disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {c.title}
                        </button>
                        <div className="flex flex-none items-center gap-0.5 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                          <button
                            type="button"
                            onClick={() => startRename(c)}
                            disabled={streaming}
                            aria-label="Rename conversation"
                            title="Rename"
                            className="rounded p-0.5 text-slate-400 hover:text-indigo-600 disabled:cursor-not-allowed dark:text-slate-500 dark:hover:text-indigo-400"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(c)}
                            disabled={streaming}
                            aria-label="Delete conversation"
                            title="Delete"
                            className="rounded p-0.5 text-slate-400 hover:text-red-600 disabled:cursor-not-allowed dark:text-slate-500 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Chat Area */}
        <div className="card flex h-[640px] flex-col overflow-hidden lg:col-span-3">
          <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
            {messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
                  <Bot className="h-6 w-6" />
                </div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {isHindi ? 'अपने कार्यक्षेत्र के बारे में कुछ भी पूछें' : 'Ask anything about your workspace'}
                </h2>
                <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                  {isHindi
                    ? 'सभी उत्तर सुरक्षित केवल-पढ़ने योग्य एनालिटिक्स टूल का उपयोग करके सीधे आपकी कंपनी के डेटा से आते हैं।'
                    : "All answers come strictly from your company's own data using safe read-only analytics tools."}
                </p>
                <div className="mt-4 inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white p-0.5 text-[11px] dark:border-slate-800 dark:bg-slate-900">
                  <Languages className="ml-1.5 h-3 w-3 text-slate-400" />
                  {[
                    ['en', 'English'],
                    ['hinglish', 'Hinglish'],
                  ].map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setPromptLang(key)}
                      className={`rounded-full px-2.5 py-1 font-semibold transition ${
                        promptLang === key
                          ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                          : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="mt-4 flex max-w-xl flex-wrap justify-center gap-2">
                  {suggestedPrompts.map((p) => (
                    <button
                      key={p}
                      type="button"
                      disabled={quotaExceeded || streaming}
                      onClick={() => handleSend(p)}
                      className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300 dark:hover:border-indigo-500/30 dark:hover:bg-indigo-500/15 dark:hover:text-indigo-300"
                    >
                      {p}
                    </button>
                  ))}
                </div>
                <p className="mt-5 flex max-w-md items-start gap-1.5 text-[11px] text-slate-400 dark:text-slate-500">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 flex-none" />
                  {isHindi
                    ? 'केवल आपका प्रश्न और उत्तर देने के लिए आवश्यक संक्षिप्त परिणाम ही कॉन्फ़िगर किए गए AI प्रदाता को भेजे जाते हैं। डेटा आपके कार्यक्षेत्र तक सीमित है।'
                    : 'Only your question and the compact results needed to answer it are sent to the configured AI provider. Data is scoped to your workspace.'}
                </p>
              </div>
            ) : (
              messages.map((m) =>
                m.role === 'user' ? (
                  <div key={m.id} className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl bg-indigo-600 px-4 py-3 text-sm text-white">
                      <p className="whitespace-pre-wrap leading-relaxed">{m.content}</p>
                    </div>
                  </div>
                ) : (
                  <AssistantMessage
                    key={m.id}
                    m={m}
                    streaming={streaming}
                    quotaExceeded={quotaExceeded}
                    expandedReasoning={expandedReasoning}
                    expandedData={expandedData}
                    onToggleReasoning={toggleReasoning}
                    onToggleData={toggleData}
                    onFeedback={handleFeedback}
                    onRegenerate={handleRegenerate}
                    onFollowUp={handleSend}
                  />
                )
              )
            )}
            <div ref={bottomRef} />
          </div>

          {/* Input Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="border-t border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
          >
            {quotaExceeded && (
              <p className="mb-2 rounded-lg bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                Monthly limit reached ({usage.used}/{usage.limit} queries). Upgrade your plan to continue using AI
                Assistant.
              </p>
            )}
            <div className="flex items-center gap-2">
              <input
                type="text"
                autoFocus
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={streaming || quotaExceeded}
                placeholder={
                  streaming
                    ? (isHindi ? 'जवाब दिया जा रहा है… रद्द करने के लिए रोकें दबाएं' : 'Answering… press Stop to cancel')
                    : (isHindi ? 'बिक्री, कम स्टॉक, शीर्ष उत्पादों या रीऑर्डर के बारे में पूछें...' : 'Ask about sales, low stock, top products, or reorders...')
                }
                aria-label={isHindi ? 'AI सहायक को संदेश भेजें' : 'Message the AI assistant'}
                className="input flex-1"
              />
              {streaming ? (
                <button type="button" onClick={handleStop} className="btn-secondary px-4" aria-label={isHindi ? 'बंद करें' : 'Stop generating'}>
                  <Square className="h-3.5 w-3.5 fill-current" />
                  {isHindi ? 'रोकें' : 'Stop'}
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim() || quotaExceeded}
                  className="btn-primary px-4"
                >
                  <Send className="h-4 w-4" />
                  {isHindi ? 'भेजें' : 'Send'}
                </button>
              )}
            </div>
            <p className="mt-2 flex items-start gap-1.5 text-[10px] text-slate-400 dark:text-slate-500">
              <ShieldCheck className="mt-0.5 h-3 w-3 flex-none" />
              {isHindi
                ? 'केवल पढ़ने योग्य सहायक। केवल आपका प्रश्न और आवश्यक संक्षिप्त परिणाम ही AI प्रदाता को भेजे जाते हैं। AI गलतियाँ कर सकता है — महत्वपूर्ण संख्याओं की जांच करें।'
                : 'Read-only assistant. Only your question and the compact results needed to answer it are sent to the configured AI provider. AI can make mistakes — verify important numbers.'}
            </p>
          </form>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleteConvMutation.isPending) setDeleteTarget(null);
        }}
        onConfirm={() => deleteTarget && deleteConvMutation.mutate(deleteTarget.id)}
        title="Delete conversation?"
        message={
          deleteTarget
            ? `"${deleteTarget.title}" and all its messages will be permanently deleted.`
            : 'This conversation will be permanently deleted.'
        }
        confirmLabel="Delete"
        danger
        loading={deleteConvMutation.isPending}
      />
    </div>
  );
}
