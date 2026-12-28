import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';

export function Forbidden() {
  const { t } = useI18n();
  useEffect(() => {
    document.title = '403 Forbidden — VyaparFlow';
  }, []);

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-red-50 dark:bg-red-500/15 text-red-600 dark:text-red-400">
        <ShieldAlert className="h-7 w-7" />
      </div>
      <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">403 — {t('system.forbiddenTitle')}</h1>
      <p className="mt-2 max-w-md text-sm text-slate-600 dark:text-slate-400">
        {t('system.forbiddenDesc')}
      </p>
      <Link to="/dashboard" className="btn-primary mt-6">
        {t('system.goDashboard')}
      </Link>
    </div>
  );
}
