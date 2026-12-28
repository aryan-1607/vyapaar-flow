import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { FileQuestion } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';

export function NotFound() {
  const { t } = useI18n();
  useEffect(() => {
    document.title = '404 Not Found — VyaparFlow';
  }, []);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-400">
        <FileQuestion className="h-7 w-7" />
      </div>
      <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">404 — {t('system.notFoundTitle')}</h1>
      <p className="mt-2 max-w-md text-sm text-slate-600 dark:text-slate-400">{t('system.notFoundDesc')}</p>
      <Link to="/dashboard" className="btn-primary mt-6">
        {t('system.goDashboard')}
      </Link>
    </div>
  );
}
