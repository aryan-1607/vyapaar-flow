import { useState } from 'react';
import {
  Bot,
  Building2,
  Check,
  LayoutDashboard,
  LogOut,
  Minus,
  Package,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  UserCog,
  Users,
  Warehouse,
} from 'lucide-react';
import { can } from '../../utils/permissions';
import { Spotlight } from '../../components/Spotlight';

const ROLES = [
  { id: 'owner', label: 'Owner', summary: 'Full workspace control including team management and AI.' },
  { id: 'admin', label: 'Admin', summary: 'Manage team members, products, orders, stock, customers and AI.' },
  { id: 'manager', label: 'Manager', summary: 'Manage products, orders, stock adjustments, customers and AI.' },
  { id: 'staff', label: 'Staff', summary: 'Create orders, manage customers and view stock counts.' },
  { id: 'viewer', label: 'Viewer', summary: 'Read-only view across orders, stock and customers.' },
];

const ACTION_CHECKS = [
  { key: 'order:create', label: 'Create orders' },
  { key: 'order:status', label: 'Update order status' },
  { key: 'product:write', label: 'Add / edit products' },
  { key: 'stock:adjust', label: 'Adjust stock' },
  { key: 'customer:write', label: 'Add / edit customers' },
  { key: 'customer:delete', label: 'Delete customers' },
  { key: 'ai:view', label: 'AI Insights & Assistant' },
  { key: 'team:manage', label: 'Manage team & roles' },
];

const SECURITY_CARDS = [
  {
    icon: ShieldCheck,
    title: 'Role-based access',
    body: 'Assign Owner, Admin, Manager, Staff or Viewer so each person sees and updates only their own area.',
  },
  {
    icon: Building2,
    title: 'Separate business data',
    body: 'Every business gets its own isolated workspace for products, stock counts, customers and invoices.',
  },
  {
    icon: LogOut,
    title: 'Log out everywhere',
    body: 'Rotating sessions protect active logins, and one button signs out every device whenever you need.',
  },
];

export function RoleSwitcher() {
  const [role, setRole] = useState('manager');
  const activeRole = ROLES.find((r) => r.id === role) || ROLES[0];

  const menuItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, visible: true },
    { id: 'products', label: 'Products', icon: Package, visible: true },
    { id: 'inventory', label: 'Inventory', icon: Warehouse, visible: true, badge: '2' },
    { id: 'orders', label: 'Orders', icon: ShoppingCart, visible: true },
    { id: 'customers', label: 'Customers', icon: Users, visible: true },
    { id: 'ai-insights', label: 'AI Insights', icon: Sparkles, visible: can(role, 'ai:view') },
    { id: 'ai-chat', label: 'AI Assistant', icon: Bot, visible: can(role, 'ai:view') },
    { id: 'team', label: 'Team', icon: UserCog, visible: can(role, 'team:manage') },
    { id: 'profile', label: 'Profile & Settings', icon: Settings, visible: true },
  ];

  const visibleMenu = menuItems.filter((item) => item.visible);

  return (
    <section
      id="security"
      aria-labelledby="roles-heading"
      className="border-t border-[#FBF3E4]/10 py-20 lg:py-28"
    >
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="max-w-2xl">
          <p className="text-sm font-bold uppercase tracking-wider text-[#FF8A7D]">
            Roles and security
          </p>
          <h2
            id="roles-heading"
            className="font-display mt-3 text-[2.25rem] font-bold leading-[1.08] tracking-[-0.02em] text-[#FBF3E4] sm:text-5xl"
          >
            Your team, your rules
          </h2>
          <p className="mt-4 text-[17px] leading-relaxed text-[#FBF3E4]/78">
            Switch roles to see the exact sidebar items and actions allowed by VyaparFlow&apos;s permission rules.
          </p>
        </div>

        {/* Security cards with glowing coral borders */}
        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {SECURITY_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <Spotlight
                key={card.title}
                borderGlow
                className="rounded-2xl border border-[#FBF3E4]/12 bg-[#09182E] p-6"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FF6F61]/18 text-[#FF8A7D]">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <h3 className="mt-4 text-lg font-bold text-[#FBF3E4]">{card.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#FBF3E4]/78">{card.body}</p>
              </Spotlight>
            );
          })}
        </div>

        {/* Interactive role tabs */}
        <div
          className="mt-10 flex flex-wrap gap-2"
          role="tablist"
          aria-label="Preview permissions by role"
        >
          {ROLES.map((r) => {
            const selected = r.id === role;
            return (
              <button
                key={r.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setRole(r.id)}
                className={`rounded-lg px-4 py-2 text-sm font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF6F61] ${
                  selected
                    ? 'bg-[#B8382B] text-[#FFFBF3]'
                    : 'border border-[#FBF3E4]/15 bg-[#09182E] text-[#FBF3E4] hover:border-[#FF6F61]/55'
                }`}
              >
                {r.label}
              </button>
            );
          })}
        </div>

        <Spotlight
          borderGlow
          className="mt-5 overflow-hidden rounded-3xl border border-[#FBF3E4]/12 bg-[#09182E]"
        >
          <div className="grid md:grid-cols-12">
            <div className="border-b border-[#FBF3E4]/10 bg-[#030A14]/65 p-5 md:col-span-5 md:border-r md:border-b-0 lg:col-span-4">
              <div className="border-b border-[#FBF3E4]/10 pb-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#FBF3E4]/60">
                  Company
                </p>
                <p className="text-sm font-bold text-[#FBF3E4]">Patel Wholesale Co.</p>
                <p className="mt-1 inline-flex rounded-full bg-[#FF6F61]/18 px-2 py-0.5 text-[11px] font-bold text-[#FFA196]">
                  {activeRole.label}
                </p>
              </div>
              <ul className="mt-4 space-y-1" aria-label="Visible sidebar menu items">
                {visibleMenu.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li
                      key={item.id}
                      className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm font-bold ${
                        item.id === 'dashboard'
                          ? 'bg-[#FF6F61]/18 text-[#FFA196]'
                          : 'text-[#FBF3E4]/82'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{item.label}</span>
                      </span>
                      {item.badge && (
                        <span className="rounded-full bg-[#F5A524] px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-[#050E1C]">
                          {item.badge}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="p-6 md:col-span-7 lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-xl font-bold text-[#FBF3E4]">
                  {activeRole.label} permissions
                </h3>
                <span className="text-xs font-bold tabular-nums text-[#FBF3E4]/65">
                  {visibleMenu.length} of {menuItems.length} menu items shown
                </span>
              </div>
              <p className="mt-1.5 text-sm leading-relaxed text-[#FBF3E4]/78">
                {activeRole.summary}
              </p>

              <ul className="mt-6 grid gap-3 sm:grid-cols-2">
                {ACTION_CHECKS.map((action) => {
                  const allowed = can(role, action.key);
                  return (
                    <li
                      key={action.key}
                      className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm ${
                        allowed
                          ? 'border-[#1F9D6B]/40 bg-[#1F9D6B]/14 text-[#FBF3E4]'
                          : 'border-[#FBF3E4]/10 bg-[#030A14]/45 text-[#FBF3E4]/55'
                      }`}
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                          allowed
                            ? 'bg-[#1F9D6B] text-white'
                            : 'bg-[#FBF3E4]/15 text-[#FBF3E4]/60'
                        }`}
                      >
                        {allowed ? (
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </span>
                      <span className="font-bold">{action.label}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </Spotlight>
      </div>
    </section>
  );
}
