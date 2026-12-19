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
  User,
  LogOut,
  Menu,
  X,
  Sparkles,
  Bot,
  MailWarning,
  KeyRound,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { inventoryApi } from '../api/endpoints';
import { can } from '../utils/permissions';
import { StatusBadge } from '../components/StatusBadge';

export function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const { data: lowStockItems } = useQuery({
    queryKey: ['low-stock'],
    queryFn: inventoryApi.lowStock,
  });

  const lowStockCount = Array.isArray(lowStockItems) ? lowStockItems.length : 0;

  const navItems = [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/products', label: 'Products', icon: Package },
    { to: '/inventory', label: 'Inventory', icon: Warehouse, badge: lowStockCount },
    { to: '/orders', label: 'Orders', icon: ShoppingCart },
    { to: '/customers', label: 'Customers', icon: Users },
    ...(can(user?.role, 'ai:view')
      ? [
          { to: '/ai/insights', label: 'AI Insights', icon: Sparkles },
          { to: '/ai/chat', label: 'AI Assistant', icon: Bot },
        ]
      : []),
    ...(can(user?.role, 'team:manage') ? [{ to: '/team', label: 'Team', icon: UserCog }] : []),
    { to: '/profile', label: 'Profile', icon: User },
  ];

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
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
              `flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition ${
                isActive
                  ? 'bg-indigo-50 text-indigo-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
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
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white md:flex print:hidden">
        <div className="border-b border-slate-200 px-5 py-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Company</p>
          <p className="mt-0.5 truncate text-base font-bold text-slate-900" title={user?.tenantName}>
            {user?.tenantName || 'Workspace'}
          </p>
        </div>
        {renderLinks()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex md:hidden print:hidden">
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 flex w-64 flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Company</p>
                <p className="mt-0.5 truncate text-base font-bold text-slate-900">
                  {user?.tenantName || 'Workspace'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close menu"
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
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
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 md:px-6 print:hidden">
          <div className="flex min-w-0 items-center gap-3 md:hidden">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="truncate text-sm font-semibold text-slate-900">
              {user?.tenantName || 'VyaparFlow'}
            </span>
          </div>

          <div className="ml-auto flex items-center gap-3">
            <Link
              to="/profile"
              title="Edit Profile"
              className="flex items-center gap-2 rounded-lg px-2 py-1 transition hover:bg-slate-100"
            >
              {user?.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.name}
                  className="h-7 w-7 rounded-full border border-slate-200 object-cover"
                />
              ) : (
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-700">
                  {(user?.name || 'U').charAt(0).toUpperCase()}
                </span>
              )}
              <span className="hidden text-sm font-medium text-slate-700 sm:inline">{user?.name}</span>
              <StatusBadge value={user?.role} />
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="btn-secondary px-3 py-1.5 text-xs"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Logout</span>
            </button>
          </div>
        </header>

        {/* F3: Soft email verification banner (never locks users out of the app) */}
        {(!user?.emailVerified || user?.pendingEmail) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900 md:px-6 print:hidden">
            <div className="flex items-center gap-2">
              <MailWarning className="h-4 w-4 shrink-0 text-amber-600" />
              <span>
                {user?.pendingEmail ? (
                  <>
                    Please verify your new email address (<strong>{user.pendingEmail}</strong>) to complete the change.
                  </>
                ) : (
                  <>
                    Your email address (<strong>{user?.email}</strong>) is not verified yet. Please verify to keep your account secure.
                  </>
                )}
              </span>
            </div>
            <Link
              to="/onboarding/verify-email"
              className="font-semibold text-amber-900 underline underline-offset-2 hover:text-amber-700"
            >
              Verify email
            </Link>
          </div>
        )}

        {/* F3/N5: Temporary password prompt for admin-created accounts */}
        {user?.mustChangePassword && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-200 bg-indigo-50 px-4 py-2 text-xs text-indigo-900 md:px-6 print:hidden">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 shrink-0 text-indigo-600" />
              <span>You are using a temporary password. Please set your own password from Profile.</span>
            </div>
            <Link
              to="/profile"
              className="font-semibold text-indigo-900 underline underline-offset-2 hover:text-indigo-700"
            >
              Change password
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
