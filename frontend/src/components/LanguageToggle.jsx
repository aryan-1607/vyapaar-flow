import { Languages } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';

export function LanguageToggle({ className = '', compact = false }) {
  const { isHindi, toggleLang, t } = useI18n();

  return (
    <button
      type="button"
      onClick={toggleLang}
      aria-label={t('common.switchLangLabel')}
      title={t('common.switchLangLabel')}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border border-slate-300/80 bg-white/75 px-2.5 py-1.5 text-xs font-bold text-slate-700 shadow-xs backdrop-blur transition-colors hover:border-slate-400 hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF6F61] dark:border-white/15 dark:bg-white/[0.06] dark:text-slate-200 dark:hover:border-white/30 dark:hover:bg-white/10 ${className}`}
    >
      <Languages className="h-3.5 w-3.5 shrink-0 text-[#FF6F61]" aria-hidden="true" />
      <span>{isHindi ? (compact ? 'EN' : 'English') : (compact ? 'हिं' : 'हिन्दी')}</span>
    </button>
  );
}
