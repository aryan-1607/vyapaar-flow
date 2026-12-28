import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  LayoutDashboard,
  Package,
  Warehouse,
  ShoppingCart,
  Users,
  UserCog,
  Settings,
  LogOut,
  Menu,
  X,
  Sparkles,
  Bot,
  FileText,
  MailWarning,
  KeyRound,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { inventoryApi } from '../api/endpoints';
import { can } from '../utils/permissions';
import { StatusBadge } from '../components/StatusBadge';
import { LanguageToggle } from '../components/LanguageToggle';

export function AppLayout() {
  const { user, logout } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const { data: lowStockItems } = useQuery({
    queryKey: ['low-stock'],
    queryFn: inventoryApi.lowStock,
  });

  const lowStockCount = Array.isArray(lowStockItems) ? lowStockItems.length : 0;

  const navItems = [
    { to: '/dashboard', label: t('nav.dashboard'), icon: LayoutDashboard },
    { to: '/products', label: t('nav.products'), icon: Package },
    { to: '/inventory', label: t('nav.inventory'), icon: Warehouse, badge: lowStockCount },
    { to: '/orders', label: t('nav.orders'), icon: ShoppingCart },
    { to: '/customers', label: t('nav.customers'), icon: Users },
    ...(can(user?.role, 'ai:view')
      ? [
          { to: '/ai/insights', label: t('nav.aiInsights'), icon: Sparkles },
          { to: '/ai/chat', label: t('nav.aiAssistant'), icon: Bot },
          { to: '/ai/documents', label: t('nav.aiDocuments'), icon: FileText },
        ]
      : []),
    ...(can(user?.role, 'team:manage') ? [{ to: '/team', label: t('nav.team'), icon: UserCog }] : []),
    { to: '/profile', label: t('nav.profile'), icon: Settings },
  ];

  const handleLogout = async () => {
    await logout();
    navigate('/', { replace: true });
  };

  const renderLinks = (onClickItem) => (
    <nav className="flex-1 space-y-1 px-3 py-4">
      {navItems.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={onClickItem}
            className={({ isActive }) =>
              `flex items-center justify-between rounded-lg px-3 py-2 text-sm font-bold transition ${
                isActive
                  ? 'bg-[#FF6F61]/12 text-[#B8382B] ring-1 ring-[#FF6F61]/35 dark:bg-[#FF6F61]/18 dark:text-[#FFA196] dark:ring-[#FF6F61]/30'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-[#FBF3E4]/80 dark:hover:bg-white/8 dark:hover:text-[#FBF3E4]'
              }`
            }
          >
            <span className="flex items-center gap-3">
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </span>
            {item.badge > 0 && (
              <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">
                {item.badge}
              </span>
            )}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white text-slate-900 dark:border-white/10 dark:bg-[#050E1C] dark:text-[#FBF3E4] md:sticky md:top-0 md:flex md:h-screen md:overflow-y-auto print:hidden">
        <div className="border-b border-slate-200 px-5 py-4 dark:border-white/10">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#FBF3E4]/60">{t('common.company')}</p>
          <p className="mt-0.5 truncate text-base font-bold text-slate-900 dark:text-[#FBF3E4]" title={user?.tenantName}>
            {user?.tenantName || t('common.workspace')}
          </p>
        </div>
        {renderLinks()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex md:hidden print:hidden">
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 flex w-64 flex-col bg-white text-slate-900 shadow-xl dark:bg-[#050E1C] dark:text-[#FBF3E4]">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-white/10">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#FBF3E4]/60">{t('common.company')}</p>
                <p className="mt-0.5 truncate text-base font-bold text-slate-900 dark:text-[#FBF3E4]">
                  {user?.tenantName || t('common.workspace')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label={t('common.closeMenu')}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-[#FBF3E4]/75 dark:hover:bg-white/10 dark:hover:text-[#FBF3E4]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderLinks(() => setMobileOpen(false))}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 md:px-6 print:hidden">
          <div className="flex min-w-0 items-center gap-3 md:hidden">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label={t('common.openMenu')}
              className="rounded-lg p-1.5 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
              {user?.tenantName || 'VyaparFlow'}
            </span>
          </div>

          <div className="ml-auto flex items-center gap-3">
            <LanguageToggle compact />
            <Link
              to="/profile"
              title={t('nav.profile')}
              className="flex items-center gap-2 rounded-lg px-2 py-1 transition hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {user?.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.name}
                  className="h-7 w-7 rounded-full border border-slate-200 dark:border-slate-800 object-cover"
                />
              ) : (
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                  {(user?.name || 'U').charAt(0).toUpperCase()}
                </span>
              )}
              <span className="hidden text-sm font-medium text-slate-700 dark:text-slate-300 sm:inline">{user?.name}</span>
              <StatusBadge value={user?.role} />
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="btn-secondary px-3 py-1.5 text-xs"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{t('common.logout')}</span>
            </button>
          </div>
        </header>

        {/* F3: Soft email verification banner (never locks users out of the app) */}
        {(!user?.emailVerified || user?.pendingEmail) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200 md:px-6 print:hidden">
            <div className="flex items-center gap-2">
              <MailWarning className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                {user?.pendingEmail
                  ? t('banner.verifyPendingEmail', { email: user.pendingEmail })
                  : t('banner.verifyEmail', { email: user?.email })}
              </span>
            </div>
            <Link
              to="/onboarding/verify-email"
              className="font-semibold text-amber-900 dark:text-amber-200 underline underline-offset-2 hover:text-amber-700 dark:hover:text-amber-300"
            >
              {t('banner.verifyAction')}
            </Link>
          </div>
        )}

        {/* F3/N5: Temporary password prompt for admin-created accounts */}
        {user?.mustChangePassword && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-500/15 px-4 py-2 text-xs text-indigo-900 dark:text-indigo-200 md:px-6 print:hidden">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
              <span>{t('banner.tempPassword')}</span>
            </div>
            <Link
              to="/profile"
              className="font-semibold text-indigo-900 dark:text-indigo-200 underline underline-offset-2 hover:text-indigo-700 dark:hover:text-indigo-300"
            >
              {t('banner.changePassword')}
            </Link>
          </div>
        )}

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 md:p-6 lg:p-8 print:max-w-none print:p-0">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
