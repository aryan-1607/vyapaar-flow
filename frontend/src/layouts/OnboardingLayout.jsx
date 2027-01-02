import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Check, LogOut } from 'lucide-react';
import BrandLogo from '../components/BrandLogo';
import { useAuth } from '../auth/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { LanguageToggle } from '../components/LanguageToggle';

const STEPS = [
  { path: '/onboarding/verify-email', number: 1, label: 'Email OTP' },
  { path: '/onboarding/organization', number: 2, label: 'Organization Profile' },
  { path: '/onboarding/inventory-type', number: 3, label: 'Inventory Focus' },
];

export function OnboardingLayout() {
  const { user, logout } = useAuth();
  const { t, isHindi } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();

  const steps = [
    { path: '/onboarding/verify-email', number: 1, label: isHindi ? 'ईमेल OTP' : 'Email OTP' },
    { path: '/onboarding/organization', number: 2, label: isHindi ? 'संगठन प्रोफ़ाइल' : 'Organization Profile' },
    { path: '/onboarding/inventory-type', number: 3, label: isHindi ? 'स्टॉक फोकस' : 'Inventory Focus' },
  ];

  const currentIdx = Math.max(
    0,
    steps.findIndex((s) => location.pathname.startsWith(s.path))
  );

  const handleLogout = () => {
    logout();
    navigate('/', { replace: true });
  };

  return (
    <div className="min-h-screen">
      {/* Top Bar */}
      <header className="border-b border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-900 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <BrandLogo className="h-9 w-9 shadow-xs" rounded="rounded-lg" />
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-slate-100">VyaparFlow</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isHindi ? 'कार्यक्षेत्र सेटअप' : 'Workspace Setup'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <LanguageToggle compact />
            <span className="hidden text-xs text-slate-500 dark:text-slate-400 sm:inline">{user?.email}</span>
            <button
              type="button"
              onClick={handleLogout}
              className="btn-secondary px-3 py-1.5 text-xs"
            >
              <LogOut className="h-3.5 w-3.5" />
              {t('common.logout')}
            </button>
          </div>
        </div>
      </header>

      {/* Progress Stepper */}
      <div className="mx-auto max-w-4xl px-4 pt-8 sm:px-6">
        <nav aria-label={isHindi ? 'ऑनबोर्डिंग प्रगति' : 'Onboarding progress'} className="mb-8">
          <ol className="flex items-center justify-between gap-2">
            {steps.map((step, idx) => {
              const isEmailStep = step.path === '/onboarding/verify-email';
              const done = isEmailStep ? Boolean(user?.emailVerified) : idx < currentIdx;
              const active = idx === currentIdx;
              return (
                <li key={step.path} className="flex flex-1 items-center">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold transition ${
                        done
                          ? 'bg-emerald-600 text-white'
                          : active
                          ? 'bg-indigo-600 text-white ring-4 ring-indigo-100 dark:ring-indigo-500/30'
                          : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {done ? <Check className="h-4 w-4" /> : step.number}
                    </span>
                    <span
                      className={`hidden text-sm font-medium sm:inline ${
                        active ? 'text-slate-900 dark:text-slate-100' : done ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {step.label}
                    </span>
                  </div>
                  {idx < STEPS.length - 1 && (
                    <div
                      className={`mx-3 h-0.5 flex-1 rounded ${
                        done ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-700'
                      }`}
                    />
                  )}
                </li>
              );
            })}
          </ol>
        </nav>

        <div className="pb-12">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
