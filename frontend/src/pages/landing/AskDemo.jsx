import { useState } from 'react';
import { Bot, Lock, ShieldCheck } from 'lucide-react';
import { Spotlight } from '../../components/Spotlight';
import { useI18n } from '../../i18n/I18nContext';
import { formatINR } from './godownData';

const SAMPLE_QA = [
  {
    id: 'low-stock',
    question: 'What is running low?',
    summary: '2 SKUs are currently below their reorder level.',
    rows: [
      { label: 'Basmati Rice 25 kg (RICE-BAS-25)', value: '6 bags left', note: 'Reorder 80 bags' },
      { label: 'Assam Leaf Tea 10 kg (TEA-ASSAM-10)', value: '14 cartons left', note: 'Reorder 40 cartons' },
    ],
    tone: 'amber',
  },
  {
    id: 'top-customers',
    question: 'Who are my top customers?',
    summary: 'Top 3 customers by order value over the last 30 days.',
    rows: [
      { label: 'Mehta Kirana Wholesale', value: formatINR(184500), note: '6 orders' },
      { label: 'Shree Ganesh Provision', value: formatINR(124500), note: '4 orders' },
      { label: 'Lakshmi Mart Distribution', value: formatINR(92400), note: '3 orders' },
    ],
    tone: 'neutral',
  },
  {
    id: 'weekly-sales',
    question: 'How were sales this week?',
    summary: `Total order value reached ${formatINR(124500)} across 9 orders.`,
    rows: [
      { label: 'Orders fulfilled', value: '7 orders', note: formatINR(102300) },
      { label: 'Orders in progress', value: '2 orders', note: formatINR(22200) },
      { label: 'Average order value', value: formatINR(13833), note: 'This week' },
    ],
    tone: 'green',
  },
];

export function AskDemo() {
  const { isHindi } = useI18n();
  const [selectedId, setSelectedId] = useState(SAMPLE_QA[0].id);
  const [history, setHistory] = useState([SAMPLE_QA[0]]);

  const handleAsk = (qa) => {
    setSelectedId(qa.id);
    setHistory((prev) => {
      if (prev.some((item) => item.id === qa.id)) {
        return [...prev.filter((item) => item.id !== qa.id), qa];
      }
      return [...prev.slice(-1), qa];
    });
  };

  return (
    <section
      id="ai"
      aria-labelledby="ask-heading"
      className="border-t border-vfl-ink/10 py-20 lg:py-28"
    >
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="grid gap-12 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-5">
            <p className="text-sm font-bold uppercase tracking-wider text-vfl-accent">
              {isHindi ? 'AI सहायक' : 'AI Assistant'}
            </p>
            <h2
              id="ask-heading"
              className="font-display mt-3 text-[2.25rem] font-bold leading-[1.08] tracking-[-0.02em] text-vfl-ink sm:text-5xl"
            >
              {isHindi ? 'अपने बिज़नेस से पूछें' : 'Ask your business'}
            </h2>
            <p className="mt-4 text-[17px] leading-relaxed text-vfl-ink/78">
              {isHindi
                ? 'किसी भी सवाल पर टैप करें और देखें कि VyaparFlow आपके स्टॉक, ग्राहकों और ऑर्डर की जानकारी कैसे देता है।'
                : 'Tap a sample question to see how VyaparFlow summarizes stock, customers and orders from your own records.'}
            </p>

            <div className="mt-6 flex items-start gap-3 rounded-2xl border border-vfl-ink/12 bg-vfl-card p-4 text-sm text-vfl-ink/82">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-vfl-accent" aria-hidden="true" />
              <p>
                <strong className="font-bold text-vfl-ink">
                  {isHindi ? 'रीड-ओनली सहायक।' : 'Read-only assistant.'}
                </strong>{' '}
                {isHindi
                  ? 'यह केवल आपके डेटा से जुड़े सवालों के जवाब देता है और कोई रिकॉर्ड बनाता, बदलता या हटाता नहीं है।'
                  : 'It answers questions about your data and never creates, edits or deletes records.'}
              </p>
            </div>

            <div className="mt-6 space-y-2.5" role="group" aria-label="Sample questions">
              {SAMPLE_QA.map((qa) => {
                const isActive = qa.id === selectedId;
                return (
                  <button
                    key={qa.id}
                    type="button"
                    onClick={() => handleAsk(qa)}
                    aria-pressed={isActive}
                    className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left text-sm font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF6F61] ${
                      isActive
                        ? 'border-[#B8382B] bg-[#B8382B] text-[#FFFBF3]'
                        : 'border-vfl-ink/15 bg-vfl-card text-vfl-ink hover:border-[#FF6F61]/55'
                    }`}
                  >
                    <span>{qa.question}</span>
                    <span className="text-xs opacity-80">Ask</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-7">
            <Spotlight className="overflow-hidden rounded-3xl border border-vfl-ink/12 bg-vfl-card">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-vfl-ink/10 px-5 py-3.5">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FF6F61]/18 text-vfl-accent">
                    <Bot className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-vfl-ink">Business Assistant</p>
                    <p className="inline-flex items-center gap-1 text-[11px] text-vfl-ink/65">
                      <Lock className="h-3 w-3" aria-hidden="true" />
                      Read-only · Owner, Admin &amp; Manager
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-vfl-ink/12 px-2.5 py-1 text-xs font-bold text-vfl-ink/85">
                  Sample data
                </span>
              </div>

              <div className="space-y-5 p-5 sm:p-6" aria-live="polite">
                {history.map((item) => (
                  <div key={item.id} className="space-y-3">
                    <div className="flex justify-end">
                      <p className="max-w-[85%] rounded-2xl rounded-br-sm bg-[#B8382B] px-4 py-2.5 text-sm font-bold text-[#FFFBF3]">
                        {item.question}
                      </p>
                    </div>

                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-vfl-ink/10 text-vfl-ink">
                        <Bot className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="w-full max-w-[90%] rounded-2xl rounded-tl-sm border border-vfl-ink/12 bg-vfl-inset/80 p-4">
                        <p className="text-sm font-bold text-vfl-ink">{item.summary}</p>
                        <ul className="mt-3 divide-y divide-vfl-ink/10 text-sm">
                          {item.rows.map((row) => (
                            <li
                              key={row.label}
                              className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                            >
                              <span className="text-vfl-ink/85">{row.label}</span>
                              <span className="flex items-center gap-2">
                                <span
                                  className={`font-bold tabular-nums ${
                                    item.tone === 'amber'
                                      ? 'text-vfl-amber-ink'
                                      : item.tone === 'green'
                                        ? 'text-vfl-green-ink'
                                        : 'text-vfl-ink'
                                  }`}
                                >
                                  {row.value}
                                </span>
                                <span className="rounded bg-vfl-ink/10 px-2 py-0.5 text-[11px] font-bold tabular-nums text-vfl-ink/80">
                                  {row.note}
                                </span>
                              </span>
                            </li>
                          ))}
                        </ul>
                        <p className="mt-3 text-[11px] text-vfl-ink/58">
                          Sample data · Read-only preview
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </Spotlight>
          </div>
        </div>
      </div>
    </section>
  );
}
