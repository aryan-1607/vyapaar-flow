import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bot,
  ChevronDown,
  ChevronUp,
  MessageSquarePlus,
  Send,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { aiApi } from '../../api/endpoints';
import { getErrorMessage } from '../../utils/errors';
import { PageHeader } from '../../components/PageHeader';
import { Spinner } from '../../components/Spinner';

const SUGGESTED_PROMPTS = [
  'Which products sold the most last month?',
  'How many products are low on stock?',
  'What should I reorder this week?',
  'Give me my sales summary',
  'Who are my top customers?',
];

export function AiChat() {
  const queryClient = useQueryClient();
  const [activeConvId, setActiveConvId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [expandedReasoning, setExpandedReasoning] = useState({});
  const bottomRef = useRef(null);

  useEffect(() => {
    document.title = 'AI Assistant — VyaparFlow';
  }, []);

  const usageQuery = useQuery({
    queryKey: ['ai-usage'],
    queryFn: aiApi.usage,
  });

  const convListQuery = useQuery({
    queryKey: ['ai-conversations'],
    queryFn: aiApi.conversations,
  });

  const loadConversation = async (id) => {
    setActiveConvId(id);
    try {
      const conv = await aiApi.conversation(id);
      setMessages(conv.messages || []);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const startNewChat = () => {
    setActiveConvId(null);
    setMessages([]);
    setInput('');
  };

  const deleteConvMutation = useMutation({
    mutationFn: (id) => aiApi.deleteConversation(id),
    onSuccess: (_res, id) => {
      queryClient.invalidateQueries({ queryKey: ['ai-conversations'] });
      if (activeConvId === id) startNewChat();
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const sendMutation = useMutation({
    mutationFn: (text) => aiApi.chat({ conversationId: activeConvId, message: text }),
    onSuccess: (res) => {
      setActiveConvId(res.conversationId);
      setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
      queryClient.setQueryData(['ai-usage'], res.usage);
      queryClient.invalidateQueries({ queryKey: ['ai-conversations'] });
    },
    onError: (err) => {
      toast.error(getErrorMessage(err));
    },
  });

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sendMutation.isPending]);

  const usage = usageQuery.data;
  const quotaExceeded = usage && usage.used >= usage.limit;

  const handleSend = (textToSend) => {
    const clean = (textToSend ?? input).trim();
    if (!clean || sendMutation.isPending || quotaExceeded) return;
    setInput('');
    sendMutation.mutate(clean);
  };

  const toggleReasoning = (msgId) => {
    setExpandedReasoning((prev) => ({ ...prev, [msgId]: !prev[msgId] }));
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="AI Assistant"
        subtitle="Ask questions about your sales, stock, reorders, and customers (read-only)"
        actions={
          <div className="flex items-center gap-3">
            {usage && (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {usage.used}/{usage.limit}
                </span>{' '}
                <span className="text-slate-500 dark:text-slate-400">queries this month</span>
              </div>
            )}
            <button type="button" onClick={startNewChat} className="btn-secondary text-xs">
              <MessageSquarePlus className="h-4 w-4" />
              New chat
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
        {/* Conversation History Sidebar */}
        <div className="card max-h-[600px] overflow-y-auto p-3 lg:col-span-1">
          <p className="mb-2 px-2 text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
            Recent Chats
          </p>
          {convListQuery.isLoading ? (
            <div className="flex justify-center py-6">
              <Spinner size="sm" />
            </div>
          ) : !convListQuery.data?.length ? (
            <p className="px-2 py-4 text-xs text-slate-400 dark:text-slate-500">No conversations yet.</p>
          ) : (
            <div className="space-y-1">
              {convListQuery.data.map((c) => (
                <div
                  key={c.id}
                  className={`group flex items-center justify-between gap-1 rounded-lg px-2.5 py-2 text-xs transition ${
                    activeConvId === c.id
                      ? 'bg-indigo-50 dark:bg-indigo-500/15 font-semibold text-indigo-700 dark:text-indigo-300'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => loadConversation(c.id)}
                    className="min-w-0 flex-1 truncate text-left"
                  >
                    {c.title}
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteConvMutation.mutate(c.id)}
                    aria-label="Delete conversation"
                    className="hidden rounded p-0.5 text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400 group-hover:block"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Chat Area */}
        <div className="card flex h-[600px] flex-col overflow-hidden lg:col-span-3">
          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                  <Bot className="h-6 w-6" />
                </div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Ask anything about your workspace
                </h2>
                <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                  All answers come strictly from your company&apos;s own data using safe read-only analytics tools.
                </p>
                <div className="mt-5 flex max-w-xl flex-wrap justify-center gap-2">
                  {SUGGESTED_PROMPTS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      disabled={quotaExceeded}
                      onClick={() => handleSend(p)}
                      className="rounded-full border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 transition hover:border-indigo-300 dark:hover:border-indigo-500/30 hover:bg-indigo-50 dark:hover:bg-indigo-500/15 hover:text-indigo-700 dark:hover:text-indigo-300"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm ${
                      m.role === 'user'
                        ? 'bg-indigo-600 text-white'
                        : 'border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <p className="leading-relaxed">{m.content}</p>

                    {/* Structured KPI Cards */}
                    {m.meta?.cards?.length > 0 && (
                      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {m.meta.cards.map((card, i) => (
                          <div key={i} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2">
                            <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">
                              {card.label}
                            </p>
                            <p className="mt-0.5 text-sm font-bold text-slate-900 dark:text-slate-100">{card.value}</p>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Structured Table */}
                    {m.meta?.table?.rows?.length > 0 && (
                      <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                        <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-left text-xs">
                          <thead className="bg-slate-50 dark:bg-slate-800/50 font-semibold text-slate-500 dark:text-slate-400">
                            <tr>
                              {m.meta.table.columns.map((col, idx) => (
                                <th key={idx} className="px-3 py-2">
                                  {col}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {m.meta.table.rows.map((row, rIdx) => (
                              <tr key={rIdx}>
                                {row.map((cell, cIdx) => (
                                  <td key={cIdx} className="px-3 py-1.5 text-slate-700 dark:text-slate-300">
                                    {cell}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {/* Safe Write-Action Confirmation Card */}
                    {m.meta?.actionConfirmation && (
                      <div className="mt-3 rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/15 p-3 text-xs text-amber-900 dark:text-amber-200">
                        <div className="flex items-center gap-1.5 font-semibold">
                          <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                          {m.meta.actionConfirmation.title}
                        </div>
                        <p className="mt-1 text-amber-800 dark:text-amber-300">{m.meta.actionConfirmation.description}</p>
                        {m.meta.actionConfirmation.suggestedRoute && (
                          <Link
                            to={m.meta.actionConfirmation.suggestedRoute}
                            className="btn-secondary mt-2 px-2.5 py-1 text-xs"
                          >
                            {m.meta.actionConfirmation.suggestedLabel}
                          </Link>
                        )}
                      </div>
                    )}

                    {/* Expandable "How this was calculated" */}
                    {m.meta?.reasoning && (
                      <div className="mt-2.5 border-t border-slate-200/70 dark:border-slate-800 pt-2">
                        <button
                          type="button"
                          onClick={() => toggleReasoning(m.id)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300"
                        >
                          How it was calculated
                          {expandedReasoning[m.id] ? (
                            <ChevronUp className="h-3 w-3" />
                          ) : (
                            <ChevronDown className="h-3 w-3" />
                          )}
                        </button>
                        {expandedReasoning[m.id] && (
                          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{m.meta.reasoning}</p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}

            {sendMutation.isPending && (
              <div className="flex justify-start">
                <div className="flex items-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                  <Spinner size="sm" />
                  Analyzing your workspace data...
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Input Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3"
          >
            {quotaExceeded && (
              <p className="mb-2 rounded-lg bg-amber-50 dark:bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-800 dark:text-amber-300">
                Monthly limit reached ({usage.used}/{usage.limit} queries). Upgrade your plan to continue using AI Assistant.
              </p>
            )}
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={sendMutation.isPending || quotaExceeded}
                placeholder="Ask about sales, low stock, top products, or reorders..."
                className="input flex-1"
              />
              <button
                type="submit"
                disabled={!input.trim() || sendMutation.isPending || quotaExceeded}
                className="btn-primary px-4"
              >
                <Send className="h-4 w-4" />
                Send
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
