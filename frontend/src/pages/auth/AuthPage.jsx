import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import BrandLogo from '../../components/BrandLogo';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { ThemeToggle } from '../../components/ThemeToggle';
import { LanguageToggle } from '../../components/LanguageToggle';
import { useI18n } from '../../i18n/I18nContext';
import { LoginForm } from './Login';
import { SignupForm } from './Signup';

// Keep in sync with --auth-cover-duration / --auth-reveal-duration in index.css
const COVER_MS = 400;
const REVEAL_MS = 560;

const PANEL_COPY = {
  en: {
    login: {
      title: 'New here?',
      body: 'Create your account in seconds and keep everything in one place.',
      cta: 'Sign Up',
      footer: 'Encrypted session · SSO ready',
      to: '/signup',
    },
    signup: {
      title: 'Welcome back',
      body: 'Sign in with your account details to pick up right where you left off.',
      cta: 'Sign In',
      footer: 'Fast onboarding · Zero setup',
      to: '/login',
    },
  },
  hi: {
    login: {
      title: 'नए हैं?',
      body: 'कुछ ही सेकंड में अपना खाता बनाएं और अपनी दुकान का सारा हिसाब एक जगह रखें।',
      cta: 'साइन अप करें',
      footer: 'सुरक्षित सेशन · SSO तैयार',
      to: '/signup',
    },
    signup: {
      title: 'वापस स्वागत है',
      body: 'जहाँ छोड़ा था वहीं से शुरू करने के लिए अपने खाते से लॉगिन करें।',
      cta: 'लॉगिन करें',
      footer: 'तेज़ सेटअप · बिल्कुल आसान',
      to: '/login',
    },
  },
};

function Brand() {
  return (
    <div className="auth-brand">
      <BrandLogo className="h-9 w-9 shrink-0" rounded="rounded-lg" />
      <span className="auth-brand-name">VyaparFlow</span>
    </div>
  );
}

function PanelSwitchLink({ panelMode, locationState }) {
  const { lang } = useI18n();
  const copy = PANEL_COPY[lang][panelMode];
  const isLoginPanel = panelMode === 'login';

  return (
    <Link
      to={copy.to}
      state={locationState}
      className={`auth-panel-btn${isLoginPanel ? '' : ' auth-panel-btn--back'}`}
    >
      {isLoginPanel ? (
        <>
          <span>{copy.cta}</span>
          <ArrowRight className="auth-panel-btn-icon" aria-hidden="true" />
        </>
      ) : (
        <>
          <ArrowLeft className="auth-panel-btn-icon" aria-hidden="true" />
          <span>{copy.cta}</span>
        </>
      )}
    </Link>
  );
}

function PanelContent({ panelMode, stateClass, interactive, locationState }) {
  const { lang } = useI18n();
  const copy = PANEL_COPY[lang][panelMode];

  return (
    <div
      className={`auth-panel-content auth-panel-content--${panelMode} ${stateClass}`}
      aria-hidden={!interactive}
      inert={!interactive ? true : undefined}
    >
      <div className="auth-panel-body">
        <h2 className="auth-panel-title">{copy.title}</h2>
        <p className="auth-panel-text">{copy.body}</p>
        <PanelSwitchLink panelMode={panelMode} locationState={locationState} />
      </div>
      <p className="auth-panel-footer">{copy.footer}</p>
    </div>
  );
}

function MobileAuth({ mode, locationState }) {
  const { lang } = useI18n();
  const copy = PANEL_COPY[lang][mode];

  return (
    <div className="auth-root">
      <div className="auth-mobile-stage">
        <Brand />
        <div className="auth-mobile-card">
          <div className="auth-card-toggle auth-card-toggle--mobile flex items-center gap-2">
            <LanguageToggle compact />
            <ThemeToggle />
          </div>
          <div className="auth-mobile-panel" key={`panel-${mode}`}>
            <div className="auth-mobile-panel-inner">
              <h2 className="auth-panel-title">{copy.title}</h2>
              <p className="auth-panel-text">{copy.body}</p>
              <PanelSwitchLink panelMode={mode} locationState={locationState} />
            </div>
          </div>
          <div className="auth-mobile-form" key={`form-${mode}`}>
            {mode === 'login' ? <LoginForm interactive /> : <SignupForm interactive />}
          </div>
        </div>
      </div>
    </div>
  );
}

export function AuthPage() {
  const location = useLocation();
  const mode = location.pathname === '/signup' ? 'signup' : 'login';
  const isDesktop = useMediaQuery('(min-width: 900px)');

  const [displayedMode, setDisplayedMode] = useState(mode);
  const [targetMode, setTargetMode] = useState(null);
  const [phase, setPhase] = useState('idle'); // idle | cover | reveal

  const phaseRef = useRef('idle');
  const displayedRef = useRef(mode);
  const coverTimer = useRef(null);
  const revealTimer = useRef(null);

  useEffect(() => {
    document.title = mode === 'signup' ? 'Create Account — VyaparFlow' : 'Login — VyaparFlow';
  }, [mode]);

  const clearTimers = useCallback(() => {
    if (coverTimer.current) {
      window.clearTimeout(coverTimer.current);
      coverTimer.current = null;
    }
    if (revealTimer.current) {
      window.clearTimeout(revealTimer.current);
      revealTimer.current = null;
    }
  }, []);

  useEffect(() => () => clearTimers(), [clearTimers]);

  const snapTo = useCallback(
    (next) => {
      clearTimers();
      phaseRef.current = 'idle';
      displayedRef.current = next;
      setPhase((prev) => (prev === 'idle' ? prev : 'idle'));
      setTargetMode((prev) => (prev === null ? prev : null));
      setDisplayedMode((prev) => (prev === next ? prev : next));
    },
    [clearTimers]
  );

  const startTransition = useCallback(
    (next) => {
      clearTimers();
      setTargetMode(next);
      phaseRef.current = 'cover';
      setPhase('cover');

      coverTimer.current = window.setTimeout(() => {
        coverTimer.current = null;
        phaseRef.current = 'reveal';
        setPhase('reveal');

        revealTimer.current = window.setTimeout(() => {
          revealTimer.current = null;
          phaseRef.current = 'idle';
          displayedRef.current = next;
          setDisplayedMode(next);
          setTargetMode(null);
          setPhase('idle');
        }, REVEAL_MS);
      }, COVER_MS);
    },
    [clearTimers]
  );

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (!isDesktop || prefersReduced) {
      if (displayedRef.current !== mode || phaseRef.current !== 'idle') {
        snapTo(mode);
      }
      return;
    }

    if (mode === displayedRef.current) {
      // Route returned to the currently displayed mode mid-transition: settle immediately.
      if (phaseRef.current !== 'idle') snapTo(mode);
      return;
    }

    startTransition(mode);
  }, [mode, isDesktop, snapTo, startTransition]);

  if (!isDesktop) {
    return <MobileAuth mode={mode} locationState={location.state} />;
  }

  const sheetInteractive = (sheetMode) => phase === 'idle' && displayedMode === sheetMode;
  const panelInteractive = (panelMode) => phase === 'idle' && displayedMode === panelMode;

  const sheetStateClass = (sheetMode) => {
    if (phase === 'idle') {
      return sheetMode === displayedMode ? 'is-active' : 'is-hidden';
    }
    if (phase === 'cover') {
      return sheetMode === displayedMode ? `is-covering is-covering--${sheetMode}` : 'is-hidden';
    }
    return sheetMode === targetMode ? `is-entering is-entering--${sheetMode}` : 'is-hidden';
  };

  const panelStateClass = (panelMode) => {
    if (phase === 'idle') {
      return panelMode === displayedMode ? 'is-visible' : 'is-hidden';
    }
    if (panelMode === displayedMode) {
      return phase === 'cover' ? `is-leaving is-leaving--${panelMode}` : 'is-hidden';
    }
    if (panelMode === targetMode) {
      return `is-arriving is-arriving--${panelMode}`;
    }
    return 'is-hidden';
  };

  const loginInteractive = sheetInteractive('login');
  const signupInteractive = sheetInteractive('signup');

  return (
    <div className="auth-root">
      <div className="auth-stage">
        <Brand />
        <div className="auth-card" data-phase={phase} data-mode={displayedMode}>
          <div className="auth-card-toggle flex items-center gap-2">
            <LanguageToggle compact />
            <ThemeToggle />
          </div>
          <div
            className={`auth-sheet auth-sheet--login ${sheetStateClass('login')}`}
            aria-hidden={!loginInteractive}
            inert={!loginInteractive ? true : undefined}
          >
            <div className="auth-sheet-inner">
              <LoginForm interactive={loginInteractive} />
            </div>
          </div>

          <div
            className={`auth-sheet auth-sheet--signup ${sheetStateClass('signup')}`}
            aria-hidden={!signupInteractive}
            inert={!signupInteractive ? true : undefined}
          >
            <div className="auth-sheet-inner">
              <SignupForm interactive={signupInteractive} />
            </div>
          </div>

          <PanelContent
            panelMode="login"
            stateClass={panelStateClass('login')}
            interactive={panelInteractive('login')}
            locationState={location.state}
          />
          <PanelContent
            panelMode="signup"
            stateClass={panelStateClass('signup')}
            interactive={panelInteractive('signup')}
            locationState={location.state}
          />
        </div>
      </div>
    </div>
  );
}
