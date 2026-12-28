import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import BrandLogo from '../../components/BrandLogo';
import {
  ArrowRight,
  Bot,
  Boxes,
  FileText,
  Menu,
  Package,
  ShoppingCart,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { Spotlight } from '../../components/Spotlight';
import { ThemeToggle } from '../../components/ThemeToggle';
import { LanguageToggle } from '../../components/LanguageToggle';
import { useTheme } from '../../theme/ThemeContext';
import { useI18n } from '../../i18n/I18nContext';
import {
  detect3DCapability,
  formatINR,
  GODOWN_RACKS,
  HERO_PHASES,
} from './godownData';
import { GodownFallbackSvg } from './GodownFallbackSvg';
import { OrderStory } from './OrderStory';
import { AskDemo } from './AskDemo';
import { RoleSwitcher } from './RoleSwitcher';

const LazyGodownScene = lazy(() =>
  import('./GodownScene').then((m) => ({ default: m.GodownScene }))
);

const FEATURES = [
  {
    icon: Package,
    title: 'Inventory',
    titleHi: 'स्टॉक (गोदाम)',
    description: 'Track stock levels by SKU with every stock movement recorded and low-stock flags ready early.',
    descriptionHi: 'हर सामान (SKU) का स्टॉक ट्रैक करें, हर बदलाव रिकॉर्ड रखें और कम स्टॉक का अलर्ट पहले ही पाएं।',
  },
  {
    icon: ShoppingCart,
    title: 'Orders',
    titleHi: 'ऑर्डर',
    description: 'Pick a customer and products with live subtotal, discount and tax totals as you build each order.',
    descriptionHi: 'ग्राहक और सामान चुनें; ऑर्डर बनाते समय उप-कुल, छूट और GST अपने आप जुड़ते जाते हैं।',
  },
  {
    icon: Users,
    title: 'Customers',
    titleHi: 'ग्राहक',
    description: 'Keep customer details and order history together in one searchable list.',
    descriptionHi: 'सभी ग्राहकों की जानकारी और पुराने ऑर्डर का इतिहास एक ही सूची में सुरक्षित रखें।',
  },
  {
    icon: FileText,
    title: 'Invoices',
    titleHi: 'बिल / इनवॉइस',
    description: 'Print or save clean invoices as PDF, complete with tax rate breakup and amount in words.',
    descriptionHi: 'GST दर के विवरण और शब्दों में राशि के साथ साफ़-सुथरे बिल प्रिंट या PDF में सेव करें।',
  },
  {
    icon: TrendingUp,
    title: 'Demand forecasts',
    titleHi: 'मांग का अनुमान',
    description: 'View 7, 14 or 30 day forecasts and suggested reorder quantities before shelves run dry.',
    descriptionHi: 'माल ख़त्म होने से पहले 7, 14 या 30 दिन की मांग और रीऑर्डर की सलाह देखें।',
  },
  {
    icon: Bot,
    title: 'AI assistant',
    titleHi: 'AI सहायक',
    description: 'Ask plain-language questions about stock, orders and customers. Strictly read-only.',
    descriptionHi: 'अपने स्टॉक, ऑर्डर और ग्राहकों के बारे में आसान भाषा में पूछें। यह पूरी तरह सुरक्षित (रीड-ओनली) है।',
  },
];

export function Landing() {
  const { isDark } = useTheme();
  const { t, isHindi } = useI18n();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [heroCapability] = useState(() => detect3DCapability());
  const [mountHeroCanvas, setMountHeroCanvas] = useState(false);
  const [heroPhaseIndex, setHeroPhaseIndex] = useState(0);
  const [selectedRack, setSelectedRack] = useState(null);
  const globalSpotRef = useRef(null);

  useEffect(() => {
    document.title = 'VyaparFlow: order and inventory software';
  }, []);

  // Global torch spotlight across the entire dark-navy landing page
  useEffect(() => {
    const el = globalSpotRef.current;
    if (!el || typeof window === 'undefined') return undefined;

    const prefersReduced =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return undefined;

    const isTouch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    let rafId = null;
    let targetX = window.innerWidth * 0.62;
    let targetY = window.innerHeight * 0.34;
    let currentX = targetX;
    let currentY = targetY;

    const handleMove = (e) => {
      targetX = e.clientX;
      targetY = e.clientY;
    };

    if (!isTouch) {
      window.addEventListener('pointermove', handleMove, { passive: true });
    }

    const startTime = performance.now();
    const tick = (now) => {
      if (isTouch) {
        const t = (now - startTime) * 0.0005;
        targetX = window.innerWidth * (0.5 + Math.sin(t) * 0.32);
        targetY = window.innerHeight * (0.45 + Math.cos(t * 0.72) * 0.25);
      }
      currentX += (targetX - currentX) * 0.14;
      currentY += (targetY - currentY) * 0.14;
      el.style.setProperty('--gx', `${currentX}px`);
      el.style.setProperty('--gy', `${currentY}px`);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (!isTouch) window.removeEventListener('pointermove', handleMove);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  useEffect(() => {
    if (!heroCapability.canRender3D) {
      setHeroPhaseIndex(4);
      return undefined;
    }

    let cancelled = false;
    const load = () => {
      if (!cancelled) setMountHeroCanvas(true);
    };

    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(load, { timeout: 600 });
      return () => {
        cancelled = true;
        window.cancelIdleCallback(id);
      };
    }

    const timer = window.setTimeout(load, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [heroCapability.canRender3D]);

  const activePhase = HERO_PHASES[heroPhaseIndex] || HERO_PHASES[0];
  const heroPostOrder = heroPhaseIndex >= 2;

  return (
    <div className="vf-landing relative min-h-screen overflow-x-clip text-vfl-ink">
      {/* Global spotlight beam tracking the pointer across every navy section */}
      <div ref={globalSpotRef} className="spot-global" aria-hidden="true" />

      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-[#B8382B] focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-[#FFFBF3]"
      >
        Skip to main content
      </a>

      {/* Header — adapts to the active theme */}
      <header className="sticky top-0 z-30 border-b border-vfl-ink/10 bg-vfl-bg/88 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-5 sm:px-8">
          <Link
            to="/"
            className="flex shrink-0 items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF6F61]"
          >
            <BrandLogo className="h-9 w-9" rounded="rounded-lg" />
            <span className="font-display text-xl font-bold tracking-[-0.02em] text-vfl-ink">
              VyaparFlow
            </span>
          </Link>

          <nav className="hidden items-center gap-7 text-sm font-bold text-vfl-ink/80 md:flex" aria-label="Primary">
            <a href="#how-it-works" className="hover:text-vfl-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FF6F61]">
              {isHindi ? 'यह कैसे काम करता है' : 'How it works'}
            </a>
            <a href="#features" className="hover:text-vfl-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FF6F61]">
              {isHindi ? 'सुविधाएं' : 'Features'}
            </a>
            <a href="#ai" className="hover:text-vfl-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FF6F61]">
              AI
            </a>
            <a href="#security" className="hover:text-vfl-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FF6F61]">
              {isHindi ? 'सुरक्षा' : 'Security'}
            </a>
          </nav>

          <div className="hidden items-center gap-3 md:flex">
            <LanguageToggle />
            <ThemeToggle />
            <Link
              to="/login"
              className="rounded-lg px-3 py-2 text-sm font-bold text-vfl-ink hover:bg-vfl-ink/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF6F61]"
            >
              {t('landing.signIn')}
            </Link>
            <Link
              to="/signup"
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#B8382B] px-4 py-2 text-sm font-bold text-[#FFFBF3] transition hover:bg-[#972C22] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF6F61]"
            >
              {t('landing.getStarted')}
            </Link>
          </div>

          <div className="flex items-center gap-2 md:hidden">
            <LanguageToggle compact />
            <ThemeToggle compact />
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="rounded-lg border border-vfl-ink/15 bg-vfl-card p-2 text-vfl-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF6F61]"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="border-t border-vfl-ink/10 bg-vfl-bg px-5 py-4 md:hidden">
            <nav className="flex flex-col gap-2 text-sm font-bold" aria-label="Mobile navigation">
              <a href="#how-it-works" onClick={() => setMobileMenuOpen(false)} className="rounded-lg px-3 py-2 text-vfl-ink hover:bg-vfl-ink/10">
                How it works
              </a>
              <a href="#features" onClick={() => setMobileMenuOpen(false)} className="rounded-lg px-3 py-2 text-vfl-ink hover:bg-vfl-ink/10">
                Features
              </a>
              <a href="#ai" onClick={() => setMobileMenuOpen(false)} className="rounded-lg px-3 py-2 text-vfl-ink hover:bg-vfl-ink/10">
                AI
              </a>
              <a href="#security" onClick={() => setMobileMenuOpen(false)} className="rounded-lg px-3 py-2 text-vfl-ink hover:bg-vfl-ink/10">
                Security
              </a>
              <div className="mt-2 flex flex-col gap-2 border-t border-vfl-ink/10 pt-3">
                <Link
                  to="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="inline-flex w-full items-center justify-center rounded-lg border border-vfl-ink/25 px-4 py-2 text-sm font-bold text-vfl-ink"
                >
                  Log in
                </Link>
                <Link
                  to="/signup"
                  onClick={() => setMobileMenuOpen(false)}
                  className="inline-flex w-full items-center justify-center rounded-lg bg-[#B8382B] px-4 py-2 text-sm font-bold text-[#FFFBF3]"
                >
                  Create your account
                </Link>
              </div>
            </nav>
          </div>
        )}
      </header>

      <main id="main-content">
        {/* 1. Hero with large spotlight beam over dark-navy 3D warehouse */}
        <Spotlight className="border-b border-vfl-ink/10">
          <section
            aria-labelledby="hero-headline"
            className="mx-auto flex min-h-[calc(100svh-4rem)] max-w-7xl flex-col justify-center px-5 py-12 sm:px-8 lg:py-14"
          >
            <div className="grid items-center gap-10 lg:grid-cols-[45fr_55fr]">
              <div>
                <h1
                  id="hero-headline"
                  className="font-display shimmer text-[2.5rem] leading-[1.06] tracking-[-0.02em] sm:text-[3.5rem] lg:text-[4.1rem] xl:text-[4.4rem]"
                >
                  {isHindi
                    ? 'ग्राहक के पूछने से पहले अपना स्टॉक जानें।'
                    : 'Know your stock before your customer asks.'}
                </h1>

                <p className="mt-6 max-w-xl text-[17px] leading-[1.6] text-vfl-ink/82">
                  {isHindi
                    ? 'ऑर्डर, स्टॉक, ग्राहक और GST बिल — सब कुछ एक ही जगह।'
                    : 'Orders, inventory, customers and invoices in one place.'}
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-3">
                  <Link
                    to="/signup"
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#B8382B] px-5 py-3 text-[15px] font-bold text-[#FFFBF3] transition hover:bg-[#972C22] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF6F61]"
                  >
                    {t('landing.getStarted')}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <Link
                    to="/login"
                    className="inline-flex items-center justify-center gap-2 rounded-lg border border-vfl-ink/30 bg-vfl-card/80 px-5 py-3 text-[15px] font-bold text-vfl-ink transition hover:border-[#FF6F61]/60 hover:bg-[#FF6F61]/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF6F61]"
                  >
                    {t('landing.signIn')}
                  </Link>
                </div>

                <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-bold text-vfl-ink/72">
                  <span className="inline-flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#C68B59]" aria-hidden="true" />
                    {isHindi ? 'कार्टन' : 'Cartons'}
                  </span>
                  <span className="inline-flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#1F9D6B]" aria-hidden="true" />
                    {isHindi ? 'पूरा हुआ' : 'Fulfilled'}
                  </span>
                  <span className="inline-flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#F5A524]" aria-hidden="true" />
                    {isHindi ? 'कम स्टॉक' : 'Low stock'}
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-3">
                <div className="vfl-scene-stage relative overflow-hidden rounded-3xl border border-vfl-ink/12 shadow-2xl">
                  <div className="relative h-[320px] w-full sm:h-[390px] lg:h-[440px]">
                    {heroCapability.canRender3D && mountHeroCanvas ? (
                      <Suspense
                        fallback={
                          <GodownFallbackSvg
                            variant="hero"
                            selectedRackId={selectedRack?.id}
                            onSelectRack={setSelectedRack}
                          />
                        }
                      >
                        <LazyGodownScene
                          mode="hero"
                          onPhaseChange={setHeroPhaseIndex}
                          selectedRackId={selectedRack?.id}
                          onSelectRack={setSelectedRack}
                          ariaLabel={
                            isDark
                              ? 'Interactive dark-navy 3D warehouse lit by a spotlight beam that follows your pointer.'
                              : 'Interactive sunlit 3D warehouse in warm cream tones lit by a soft spotlight beam that follows your pointer.'
                          }
                        />
                      </Suspense>
                    ) : (
                      <GodownFallbackSvg
                        variant="hero"
                        selectedRackId={selectedRack?.id}
                        onSelectRack={setSelectedRack}
                      />
                    )}

                    {selectedRack && (
                      <div
                        className="absolute right-3 bottom-3 left-3 rounded-xl border border-vfl-ink/20 bg-vfl-bg/95 p-3.5 text-vfl-ink shadow-xl backdrop-blur sm:left-auto sm:w-64"
                        role="dialog"
                        aria-label={`Stock details for ${selectedRack.name}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-mono text-[11px] text-vfl-ink/65">
                              Rack {selectedRack.id} · {selectedRack.sku}
                            </p>
                            <p className="truncate text-sm font-bold text-vfl-ink">
                              {selectedRack.name}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSelectedRack(null)}
                            aria-label="Close stock card"
                            className="rounded p-0.5 text-vfl-ink/65 hover:text-vfl-ink"
                          >
                            <X className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                        {(() => {
                          const qty = heroPostOrder ? selectedRack.postOrderStock : selectedRack.baseStock;
                          const isLow = qty <= selectedRack.reorderLevel;
                          return (
                            <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-vfl-ink/10 pt-2.5">
                              <div>
                                <p className="text-[11px] text-vfl-ink/65">On hand</p>
                                <p className="text-base font-bold tabular-nums text-vfl-ink">
                                  {qty} {selectedRack.unit}
                                </p>
                              </div>
                              <span
                                className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                                  isLow
                                    ? 'bg-[#F5A524] text-[#050E1C]'
                                    : 'bg-[#1F9D6B]/15 text-[#157A52] dark:bg-[#1F9D6B]/25 dark:text-[#7CE8BC]'
                                }`}
                              >
                                {isLow ? `Reorder ${selectedRack.suggestedReorder}` : 'Healthy stock'}
                              </span>
                            </div>
                          );
                        })()}
                        <p className="mt-1.5 text-[11px] tabular-nums text-vfl-ink/60">
                          Unit price: {formatINR(selectedRack.unitPrice)} · Sample data
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Live status bar synced to animation */}
                  <div
                    className="grid gap-3 border-t border-vfl-ink/10 bg-vfl-card/95 px-4 py-3.5 text-vfl-ink sm:grid-cols-[1fr_auto_auto] sm:items-center sm:px-5"
                    aria-live="polite"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-bold text-vfl-ink">{activePhase.sku}</p>
                      <p className="truncate text-xs text-vfl-ink/72">
                        {activePhase.itemName} · {activePhase.note}
                      </p>
                    </div>
                    <div className="flex items-baseline gap-2 sm:flex-col sm:items-end sm:gap-0">
                      <span className="text-[11px] font-bold uppercase tracking-wide text-vfl-ink/60">
                        Stock
                      </span>
                      <span className="text-lg font-bold tabular-nums text-vfl-ink">
                        {activePhase.qty}
                      </span>
                    </div>
                    <div className="flex items-center sm:justify-end">
                      <span
                        className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-bold whitespace-nowrap ${
                          activePhase.tone === 'amber'
                            ? 'bg-[#F5A524] text-[#050E1C]'
                            : activePhase.tone === 'green'
                              ? 'bg-[#1F9D6B]/15 text-[#157A52] dark:bg-[#1F9D6B]/25 dark:text-[#7CE8BC]'
                              : 'bg-[#FF6F61]/16 text-[#B8382B] dark:bg-[#FF6F61]/18 dark:text-[#FFA196]'
                        }`}
                      >
                        {activePhase.status}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Keyboard-accessible rack inspector */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                  <span className="text-xs text-vfl-ink/68">
                    {heroCapability.canRender3D
                      ? 'Move your pointer to shine the spotlight. Click a shelf to inspect.'
                      : 'Static godown preview. Select a rack to inspect stock.'}
                  </span>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Inspect rack stock">
                    {GODOWN_RACKS.map((rack) => {
                      const isSelected = selectedRack?.id === rack.id;
                      return (
                        <button
                          key={rack.id}
                          type="button"
                          onClick={() => setSelectedRack(isSelected ? null : rack)}
                          aria-pressed={isSelected}
                          className={`rounded-md px-2 py-1 text-[11px] font-bold tabular-nums transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF6F61] ${
                            isSelected
                              ? 'bg-[#B8382B] text-[#FFFBF3]'
                              : 'bg-vfl-ink/10 text-vfl-ink/80 hover:bg-vfl-ink/20'
                          }`}
                        >
                          {rack.id}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </section>
        </Spotlight>

        {/* 2. One order, four steps */}
        <OrderStory canRender3D={heroCapability.canRender3D} />

        {/* 3. Features with glowing card borders */}
        <section
          id="features"
          aria-labelledby="features-heading"
          className="border-t border-vfl-ink/10 py-20 lg:py-28"
        >
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <div className="max-w-2xl">
              <p className="text-sm font-bold uppercase tracking-wider text-vfl-accent">
                {isHindi ? 'सुविधाएं' : 'Features'}
              </p>
              <h2
                id="features-heading"
                className="font-display mt-3 text-[2.25rem] font-bold leading-[1.08] tracking-[-0.02em] text-vfl-ink sm:text-5xl"
              >
                {isHindi ? 'आपके गोदाम की हर ज़रूरत एक स्क्रीन पर' : 'Everything your godown needs on one screen'}
              </h2>
            </div>

            <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((feat) => {
                const Icon = feat.icon;
                return (
                  <Spotlight
                    key={feat.title}
                    borderGlow
                    className="rounded-2xl border border-vfl-ink/12 bg-vfl-card p-6 transition hover:bg-vfl-card-hover"
                  >
                    <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#FF6F61]/18 text-vfl-accent">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <h3 className="mt-4 text-lg font-bold text-vfl-ink">{isHindi ? feat.titleHi : feat.title}</h3>
                    <p className="mt-2 text-[15px] leading-relaxed text-vfl-ink/78">
                      {isHindi ? feat.descriptionHi : feat.description}
                    </p>
                  </Spotlight>
                );
              })}
            </div>
          </div>
        </section>

        {/* 4. Ask your business */}
        <AskDemo />

        {/* 5. Roles and security */}
        <RoleSwitcher />

        {/* 6. Final call — Cream band in dark mode, navy band in light mode */}
        <section
          aria-labelledby="cta-heading"
          className="relative z-10 bg-vfl-cta-bg py-20 text-vfl-cta-ink lg:py-28"
        >
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <div className="flex flex-col items-start justify-between gap-8 lg:flex-row lg:items-center">
              <div>
                <h2
                  id="cta-heading"
                  className="font-display text-[2.25rem] font-bold leading-[1.06] tracking-[-0.02em] text-vfl-cta-ink sm:text-5xl"
                >
                  {isHindi ? 'अपना पूरा गोदाम एक स्क्रीन पर लाएं' : 'Put your godown on one screen'}
                </h2>
                <p className="mt-3 max-w-xl text-[17px] text-vfl-cta-ink/80">
                  {isHindi
                    ? 'ऑर्डर, स्टॉक, ग्राहक और बिल एक ही जगह, साफ़ रीऑर्डर अलर्ट के साथ।'
                    : 'Orders, inventory, customers and invoices in one place, with clear reorder alerts.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  to="/signup"
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-[#B8382B] px-6 py-3.5 text-base font-bold text-[#FFFBF3] transition hover:bg-[#972C22] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vfl-cta-ink"
                >
                  {t('landing.getStarted')}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="relative z-10 border-t border-vfl-ink/10 bg-vfl-inset py-10 text-vfl-ink">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-5 sm:flex-row sm:items-center sm:px-8">
          <div className="flex items-center gap-2.5">
            <BrandLogo className="h-8 w-8" rounded="rounded-lg" />
            <span className="font-sans text-base font-bold text-vfl-ink">VyaparFlow</span>
          </div>
          <nav className="flex flex-wrap items-center gap-6 text-sm font-bold text-vfl-ink/72" aria-label="Footer">
            <a href="#how-it-works" className="hover:text-vfl-ink">{isHindi ? 'यह कैसे काम करता है' : 'How it works'}</a>
            <a href="#features" className="hover:text-vfl-ink">{isHindi ? 'सुविधाएं' : 'Features'}</a>
            <a href="#ai" className="hover:text-vfl-ink">AI</a>
            <a href="#security" className="hover:text-vfl-ink">{isHindi ? 'सुरक्षा' : 'Security'}</a>
            <Link to="/login" className="hover:text-vfl-ink">{t('landing.signIn')}</Link>
            <Link to="/signup" className="text-vfl-accent-soft hover:underline">{t('landing.getStarted')}</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
