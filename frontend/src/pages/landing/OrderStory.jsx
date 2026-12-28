import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus, Printer } from 'lucide-react';
import { calculateOrderTotals } from '../../utils/orderTotals';
import { Spotlight } from '../../components/Spotlight';
import { useI18n } from '../../i18n/I18nContext';
import {
  FORECAST_DATA,
  formatINR,
  SAMPLE_ORDER,
  STOCK_MOVEMENTS_SAMPLE,
  STORY_STEPS,
} from './godownData';
import { GodownFallbackSvg } from './GodownFallbackSvg';

const LazyGodownScene = lazy(() =>
  import('./GodownScene').then((m) => ({ default: m.GodownScene }))
);

const STORY_STEPS_HI = {
  '01': { title: 'ऑर्डर लें।', body: 'ग्राहक और सामान चुनें; कुल रकम अपने आप जुड़ती जाती है।' },
  '02': { title: 'स्टॉक अपडेट हो।', body: 'हर बदलाव स्टॉक आवाजाही (Movements) में रिकॉर्ड होता है।' },
  '03': { title: 'बिल भेजें।', body: 'GST दर के विवरण और शब्दों में राशि के साथ बिल प्रिंट या PDF में सेव करें।' },
  '04': { title: 'समय पर रीऑर्डर करें।', body: 'कम स्टॉक की सूची और 7, 14 या 30 दिन का मांग अनुमान।' },
};

function OrderBuilderPreview() {
  const { isHindi } = useI18n();
  const [quantities, setQuantities] = useState({
    'RICE-BAS-25': 40,
    'OIL-SUN-15': 12,
    'SOAP-NEEM-48': 10,
  });

  const lines = useMemo(
    () =>
      SAMPLE_ORDER.items.map((item) => ({
        ...item,
        qty: quantities[item.sku] ?? item.qty,
      })),
    [quantities]
  );

  const totals = useMemo(() => calculateOrderTotals(lines, 0), [lines]);

  const adjust = (sku, delta) => {
    setQuantities((prev) => ({
      ...prev,
      [sku]: Math.max(0, Math.min(99, (prev[sku] ?? 0) + delta)),
    }));
  };

  return (
    <div className="mt-4 rounded-xl border border-vfl-ink/12 bg-vfl-inset/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-vfl-ink/10 pb-2.5">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-vfl-ink/60">
            {isHindi ? 'ग्राहक' : 'Customer'}
          </p>
          <p className="text-sm font-bold text-vfl-ink">{SAMPLE_ORDER.customer}</p>
        </div>
        <span className="rounded-full bg-vfl-ink/10 px-2.5 py-0.5 text-xs font-bold text-vfl-ink/80">
          {isHindi ? 'उदाहरण डेटा' : 'Sample data'}
        </span>
      </div>

      <ul className="mt-3 space-y-2.5">
        {lines.map((item) => (
          <li key={item.sku} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <div className="min-w-0">
              <p className="truncate font-bold text-vfl-ink">{item.name}</p>
              <p className="font-mono text-xs text-vfl-ink/60">
                {item.sku} · {formatINR(item.unitPrice)} · {item.taxPct}% tax
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex items-center rounded-lg border border-vfl-ink/18 bg-vfl-bg">
                <button
                  type="button"
                  onClick={() => adjust(item.sku, -1)}
                  aria-label={`Decrease quantity for ${item.name}`}
                  className="p-1.5 text-vfl-ink/75 hover:text-vfl-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF6F61]"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="min-w-[2.2ch] text-center text-xs font-bold tabular-nums text-vfl-ink">
                  {item.qty}
                </span>
                <button
                  type="button"
                  onClick={() => adjust(item.sku, 1)}
                  aria-label={`Increase quantity for ${item.name}`}
                  className="p-1.5 text-vfl-ink/75 hover:text-vfl-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF6F61]"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
              <span className="min-w-[5.5rem] text-right text-sm font-bold tabular-nums text-vfl-ink">
                {formatINR(item.qty * item.unitPrice)}
              </span>
            </div>
          </li>
        ))}
      </ul>

      <dl className="mt-3 space-y-1 border-t border-vfl-ink/10 pt-3 text-sm">
        <div className="flex justify-between text-vfl-ink/70">
          <dt>{isHindi ? 'उप-कुल' : 'Subtotal'}</dt>
          <dd className="tabular-nums">{formatINR(totals.subtotal)}</dd>
        </div>
        <div className="flex justify-between text-vfl-ink/70">
          <dt>{isHindi ? 'टैक्स (GST)' : 'Tax'}</dt>
          <dd className="tabular-nums">{formatINR(totals.tax)}</dd>
        </div>
        <div className="flex justify-between pt-1 font-bold text-vfl-ink">
          <dt>{isHindi ? 'कुल ऑर्डर' : 'Order total'}</dt>
          <dd className="tabular-nums text-vfl-accent">{formatINR(totals.total)}</dd>
        </div>
      </dl>
    </div>
  );
}

function StockMovementsPreview() {
  return (
    <div className="mt-4 overflow-hidden rounded-xl border border-vfl-ink/12 bg-vfl-inset/70">
      <div className="flex items-center justify-between border-b border-vfl-ink/10 px-4 py-2.5">
        <p className="text-xs font-bold uppercase tracking-wider text-vfl-ink/65">
          Stock movements
        </p>
        <span className="rounded-full bg-vfl-ink/10 px-2.5 py-0.5 text-xs font-bold text-vfl-ink/80">
          Sample data
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-vfl-ink/10 text-vfl-ink/65">
            <tr>
              <th className="px-4 py-2 font-bold">SKU</th>
              <th className="px-3 py-2 font-bold">Reason</th>
              <th className="px-3 py-2 text-right font-bold">Change</th>
              <th className="px-4 py-2 text-right font-bold">On hand</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-vfl-ink/10">
            {STOCK_MOVEMENTS_SAMPLE.map((m) => (
              <tr key={m.id}>
                <td className="px-4 py-2.5 font-mono font-bold text-vfl-ink">{m.sku}</td>
                <td className="px-3 py-2.5 text-vfl-ink/75">
                  {m.type} · {m.ref}
                </td>
                <td className="px-3 py-2.5 text-right font-bold tabular-nums text-vfl-ink">
                  {m.change > 0 ? `+${m.change}` : m.change}
                </td>
                <td
                  className={`px-4 py-2.5 text-right font-bold tabular-nums ${
                    m.after <= 20 ? 'text-vfl-amber-ink' : 'text-vfl-ink'
                  }`}
                >
                  {m.after}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function InvoicePreview() {
  return (
    <div className="mt-4 rounded-xl border border-vfl-ink/12 bg-vfl-inset/70 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-vfl-ink/10 pb-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-vfl-accent">
            Tax invoice
          </p>
          <p className="font-bold text-vfl-ink">#{SAMPLE_ORDER.orderNo}</p>
          <p className="text-xs text-vfl-ink/65">
            {SAMPLE_ORDER.customer} · {SAMPLE_ORDER.date}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-vfl-ink/20 px-2.5 py-1 text-xs font-bold text-vfl-ink">
          <Printer className="h-3.5 w-3.5" aria-hidden="true" />
          Print / Save PDF
        </span>
      </div>

      <table className="mt-3 w-full text-xs">
        <thead className="border-b border-vfl-ink/10 text-vfl-ink/65">
          <tr>
            <th className="py-1 text-left font-bold">Tax rate</th>
            <th className="py-1 text-right font-bold">Taxable</th>
            <th className="py-1 text-right font-bold">Tax</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-vfl-ink/10">
          {SAMPLE_ORDER.taxBreakup.map((row) => (
            <tr key={row.rate}>
              <td className="py-1.5 tabular-nums text-vfl-ink">{row.rate}%</td>
              <td className="py-1.5 text-right tabular-nums text-vfl-ink/75">
                {formatINR(row.taxable)}
              </td>
              <td className="py-1.5 text-right font-bold tabular-nums text-vfl-ink">
                {formatINR(row.tax)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-3 flex items-baseline justify-between border-t border-vfl-ink/10 pt-2.5">
        <span className="text-xs font-bold uppercase tracking-wide text-vfl-ink/65">
          Grand total
        </span>
        <span className="text-lg font-bold tabular-nums text-vfl-ink">
          {formatINR(SAMPLE_ORDER.total)}
        </span>
      </div>
      <p className="mt-2 rounded-lg bg-vfl-ink/8 px-3 py-2 text-xs text-vfl-ink/80">
        <span className="font-bold">Amount in words:</span> {SAMPLE_ORDER.amountInWords}
      </p>
    </div>
  );
}

function ForecastPreview() {
  const [horizon, setHorizon] = useState(14);
  const data = FORECAST_DATA[horizon];
  const maxBar = Math.max(...data.bars, 1);

  return (
    <div className="mt-4 rounded-xl border border-vfl-ink/12 bg-vfl-inset/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold uppercase tracking-wider text-vfl-ink/65">
          Low stock &amp; forecast
        </p>
        <div
          className="inline-flex rounded-lg border border-vfl-ink/15 p-0.5"
          role="group"
          aria-label="Forecast horizon"
        >
          {[7, 14, 30].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setHorizon(d)}
              className={`rounded-md px-2.5 py-1 text-xs font-bold tabular-nums transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF6F61] ${
                horizon === d
                  ? 'bg-[#B8382B] text-[#FFFBF3]'
                  : 'text-vfl-ink/70 hover:text-vfl-ink'
              }`}
            >
              {d}d
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 space-y-2">
        {[
          { sku: 'RICE-BAS-25', name: 'Basmati Rice 25 kg', stock: 6, unit: 'bags' },
          { sku: 'TEA-ASSAM-10', name: 'Assam Leaf Tea 10 kg', stock: 14, unit: 'cartons' },
        ].map((item) => (
          <div
            key={item.sku}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#F5A524]/45 bg-[#F5A524]/14 px-3 py-2 text-xs"
          >
            <div>
              <p className="font-bold text-vfl-ink">{item.name}</p>
              <p className="tabular-nums text-vfl-ink/80">
                {item.stock} {item.unit} left · ~{data.coverDays[item.sku]}d cover
              </p>
            </div>
            <span className="rounded-full bg-[#F5A524] px-2.5 py-1 font-bold tabular-nums text-[#050E1C]">
              Reorder {data.reorderQty[item.sku]}
            </span>
          </div>
        ))}
      </div>

      <div className="mt-4">
        <div className="flex items-center justify-between text-[11px] text-vfl-ink/65">
          <span>Projected demand ({horizon} days)</span>
          <span className="font-bold tabular-nums text-vfl-ink/85">
            {data.predictedUnits['RICE-BAS-25']} bags · Sample data
          </span>
        </div>
        <div className="mt-2 flex h-20 items-end gap-1.5" role="img" aria-label={`Demand forecast bar chart over ${horizon} days`}>
          {data.bars.map((val, i) => (
            <div key={i} className="flex flex-1 flex-col items-center gap-1">
              <div
                className="w-full rounded-t-sm bg-[#FF6F61]/85 transition-all duration-300"
                style={{ height: `${Math.max(14, Math.round((val / maxBar) * 64))}px` }}
              />
              <span className="text-[10px] tabular-nums text-vfl-ink/60">
                {data.labels[i]}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function StepWidget({ stepId }) {
  if (stepId === 'order') return <OrderBuilderPreview />;
  if (stepId === 'stock') return <StockMovementsPreview />;
  if (stepId === 'invoice') return <InvoicePreview />;
  return <ForecastPreview />;
}

export function OrderStory({ canRender3D }) {
  const { isHindi } = useI18n();
  const sectionRef = useRef(null);
  const stepRefs = useRef([]);
  const [activeStep, setActiveStep] = useState(0);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : false
  );
  const [selectedRack, setSelectedRack] = useState(null);
  const [shouldMountCanvas, setShouldMountCanvas] = useState(false);

  useEffect(() => {
    const onResize = () => setIsDesktop(window.innerWidth >= 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!canRender3D || !isDesktop) return undefined;
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setShouldMountCanvas(true);
          obs.disconnect();
        }
      },
      { rootMargin: '250px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [canRender3D, isDesktop]);

  useEffect(() => {
    if (!isDesktop || !canRender3D) return undefined;
    let ctx;
    let cancelled = false;

    Promise.all([import('gsap'), import('gsap/ScrollTrigger')]).then(
      ([gsapMod, stMod]) => {
        if (cancelled) return;
        const gsap = gsapMod.gsap || gsapMod.default;
        const ScrollTrigger = stMod.ScrollTrigger || stMod.default;
        gsap.registerPlugin(ScrollTrigger);

        ctx = gsap.context(() => {
          stepRefs.current.forEach((el, idx) => {
            if (!el) return;
            ScrollTrigger.create({
              trigger: el,
              start: 'top 55%',
              end: 'bottom 45%',
              onEnter: () => setActiveStep(idx),
              onEnterBack: () => setActiveStep(idx),
            });
          });
        }, sectionRef);
      }
    );

    return () => {
      cancelled = true;
      if (ctx) ctx.revert();
    };
  }, [isDesktop, canRender3D]);

  const scrollToStep = (idx) => {
    setActiveStep(idx);
    const el = stepRefs.current[idx];
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <section
      id="how-it-works"
      ref={sectionRef}
      aria-labelledby="story-heading"
      className="border-t border-vfl-ink/10 py-20 lg:py-28"
    >
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="max-w-2xl">
          <p className="text-sm font-bold uppercase tracking-wider text-vfl-accent">
            {isHindi ? 'यह कैसे काम करता है' : 'How it works'}
          </p>
          <h2
            id="story-heading"
            className="font-display mt-3 text-[2.25rem] font-bold leading-[1.08] tracking-[-0.02em] text-vfl-ink sm:text-5xl"
          >
            {isHindi ? 'एक ऑर्डर, चार आसान कदम' : 'One order, four steps'}
          </h2>
          <p className="mt-4 text-[17px] leading-relaxed text-vfl-ink/78">
            {isHindi
              ? 'गोदाम में एक थोक ऑर्डर की पूरी प्रक्रिया देखें। जैसे ही आप स्क्रॉल करेंगे, स्पॉटलाइट अगले चरण पर जाएगा।'
              : 'Follow a single wholesale order across the godown. As you scroll, the spotlight moves to each stage.'}
          </p>
        </div>

        <div className="mt-12 grid gap-10 lg:grid-cols-12 lg:items-start">
          <div className="space-y-8 lg:col-span-5 lg:space-y-24 lg:py-8">
            {STORY_STEPS.map((step, idx) => {
              const isActive = idx === activeStep;
              return (
                <Spotlight
                  key={step.id}
                  borderGlow
                  className={`rounded-2xl border p-6 transition ${
                    isActive
                      ? 'border-[#FF6F61]/55 bg-vfl-card'
                      : 'border-vfl-ink/12 bg-vfl-card/65'
                  }`}
                >
                  <article
                    ref={(el) => {
                      stepRefs.current[idx] = el;
                    }}
                    onClick={() => isDesktop && setActiveStep(idx)}
                  >
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => scrollToStep(idx)}
                        className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF6F61] ${
                          isActive
                            ? 'bg-[#B8382B] text-[#FFFBF3]'
                            : 'bg-vfl-ink/12 text-vfl-ink'
                        }`}
                        aria-label={`Focus step ${step.step}: ${step.title}`}
                      >
                        {step.step}
                      </button>
                      <h3 className="font-display text-2xl font-bold tracking-[-0.015em] text-vfl-ink">
                        {isHindi && STORY_STEPS_HI[step.step] ? STORY_STEPS_HI[step.step].title : step.title}
                      </h3>
                    </div>
                    <p className="mt-3 text-[17px] leading-relaxed text-vfl-ink/80">
                      {isHindi && STORY_STEPS_HI[step.step] ? STORY_STEPS_HI[step.step].body : step.body}
                    </p>

                    <div className="mt-4 lg:hidden">
                      <div className="vfl-scene-stage aspect-[16/11] w-full overflow-hidden rounded-xl border border-vfl-ink/12">
                        <GodownFallbackSvg
                          variant="story"
                          stepIndex={idx}
                          ariaLabel={`Step ${step.step} godown view: ${step.title}`}
                        />
                      </div>
                    </div>

                    <StepWidget stepId={step.id} />
                  </article>
                </Spotlight>
              );
            })}
          </div>

          <div className="hidden lg:sticky lg:top-24 lg:col-span-7 lg:block">
            <Spotlight className="overflow-hidden rounded-3xl border border-vfl-ink/12 bg-vfl-card">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-vfl-ink/10 px-5 py-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold tabular-nums text-vfl-accent">
                    Step {STORY_STEPS[activeStep].step} / 04
                  </span>
                  <span className="text-sm font-bold text-vfl-ink">
                    {STORY_STEPS[activeStep].title}
                  </span>
                </div>
                <div className="flex items-center gap-1.5" role="tablist" aria-label="Story steps">
                  {STORY_STEPS.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      role="tab"
                      aria-selected={activeStep === idx}
                      onClick={() => scrollToStep(idx)}
                      className={`h-2 rounded-full transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF6F61] ${
                        activeStep === idx ? 'w-7 bg-[#FF6F61]' : 'w-2 bg-vfl-ink/25 hover:bg-vfl-ink/50'
                      }`}
                      aria-label={`Jump to step ${s.step}: ${s.title}`}
                    />
                  ))}
                </div>
              </div>

              <div className="vfl-scene-stage relative h-[460px] w-full">
                {canRender3D && shouldMountCanvas ? (
                  <Suspense
                    fallback={
                      <GodownFallbackSvg
                        variant="story"
                        stepIndex={activeStep}
                        selectedRackId={selectedRack?.id}
                        onSelectRack={setSelectedRack}
                      />
                    }
                  >
                    <LazyGodownScene
                      mode="story"
                      activeStep={activeStep}
                      selectedRackId={selectedRack?.id}
                      onSelectRack={setSelectedRack}
                      ariaLabel={`Godown spotlight on step ${STORY_STEPS[activeStep].step}: ${STORY_STEPS[activeStep].title}`}
                    />
                  </Suspense>
                ) : (
                  <GodownFallbackSvg
                    variant="story"
                    stepIndex={activeStep}
                    selectedRackId={selectedRack?.id}
                    onSelectRack={setSelectedRack}
                  />
                )}

                {selectedRack && (
                  <div className="absolute right-4 bottom-4 w-60 rounded-xl border border-vfl-ink/15 bg-vfl-bg/95 p-3 text-vfl-ink shadow-lg backdrop-blur">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-[11px] text-vfl-ink/65">
                          Rack {selectedRack.id} · {selectedRack.sku}
                        </p>
                        <p className="text-sm font-bold text-vfl-ink">{selectedRack.name}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedRack(null)}
                        aria-label="Close shelf card"
                        className="rounded px-1 text-xs text-vfl-ink/65 hover:text-vfl-ink"
                      >
                        ×
                      </button>
                    </div>
                    <p className="mt-2 text-xs tabular-nums text-vfl-ink/80">
                      On hand:{' '}
                      <strong className="font-bold text-vfl-ink">
                        {activeStep >= 1 ? selectedRack.postOrderStock : selectedRack.baseStock}{' '}
                        {selectedRack.unit}
                      </strong>
                    </p>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-vfl-ink/10 px-5 py-3 text-xs text-vfl-ink/65">
                <span>Spotlight tracks the active step. Click any shelf to inspect stock.</span>
                <div className="flex items-center gap-4">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#1F9D6B]" aria-hidden="true" />
                    Fulfilled
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#F5A524]" aria-hidden="true" />
                    Low stock
                  </span>
                </div>
              </div>
            </Spotlight>
          </div>
        </div>
      </div>
    </section>
  );
}
