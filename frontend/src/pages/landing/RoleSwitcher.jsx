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
import { useI18n } from '../../i18n/I18nContext';

const ROLES = [
  { id: 'owner', label: 'Owner', labelHi: 'मालिक (Owner)', summary: 'Full workspace control including team management and AI.', summaryHi: 'टीम प्रबंधन और AI सहित पूरे कार्यक्षेत्र का पूरा नियंत्रण।' },
  { id: 'admin', label: 'Admin', labelHi: 'एडमिन', summary: 'Manage team members, products, orders, stock, customers and AI.', summaryHi: 'टीम, सामान, ऑर्डर, स्टॉक, ग्राहक और AI का प्रबंधन।' },
  { id: 'manager', label: 'Manager', labelHi: 'मैनेजर', summary: 'Manage products, orders, stock adjustments, customers and AI.', summaryHi: 'सामान, ऑर्डर, स्टॉक बदलाव, ग्राहक और AI का प्रबंधन।' },
  { id: 'staff', label: 'Staff', labelHi: 'स्टाफ', summary: 'Create orders, manage customers and view stock counts.', summaryHi: 'ऑर्डर बनाएं, ग्राहक संभालें और स्टॉक की मात्रा देखें।' },
  { id: 'viewer', label: 'Viewer', labelHi: 'दर्शक (Viewer)', summary: 'Read-only view across orders, stock and customers.', summaryHi: 'ऑर्डर, स्टॉक और ग्राहकों की केवल पढ़ने योग्य (रीड-ओनली) जानकारी।' },
];

const ACTION_CHECKS = [
  { key: 'order:create', label: 'Create orders', labelHi: 'ऑर्डर बनाएं' },
  { key: 'order:status', label: 'Update order status', labelHi: 'ऑर्डर स्थिति बदलें' },
  { key: 'product:write', label: 'Add / edit products', labelHi: 'सामान जोड़ें / बदलें' },
  { key: 'stock:adjust', label: 'Adjust stock', labelHi: 'स्टॉक बदलें' },
  { key: 'customer:write', label: 'Add / edit customers', labelHi: 'ग्राहक जोड़ें / बदलें' },
  { key: 'customer:delete', label: 'Delete customers', labelHi: 'ग्राहक हटाएं' },
  { key: 'ai:view', label: 'AI Insights & Assistant', labelHi: 'AI सुझाव और सहायक' },
  { key: 'team:manage', label: 'Manage team & roles', labelHi: 'टीम और भूमिकाएं संभालें' },
];

const SECURITY_CARDS = [
  {
    icon: ShieldCheck,
    title: 'Role-based access',
    titleHi: 'भूमिका आधारित एक्सेस',
    body: 'Assign Owner, Admin, Manager, Staff or Viewer so each person sees and updates only their own area.',
    bodyHi: 'मालिक, एडमिन, मैनेजर, स्टाफ या दर्शक तय करें ताकि हर सदस्य केवल अपने काम का हिस्सा ही देखे और बदले।',
  },
  {
    icon: Building2,
    title: 'Separate business data',
    titleHi: 'अलग बिज़नेस डेटा',
    body: 'Every business gets its own isolated workspace for products, stock counts, customers and invoices.',
    bodyHi: 'हर दुकान/बिज़नेस को सामान, स्टॉक, ग्राहकों और बिलों के लिए अपना अलग और सुरक्षित डेटा स्पेस मिलता है।',
  },
  {
    icon: LogOut,
    title: 'Log out everywhere',
    titleHi: 'सभी डिवाइस से लॉगआउट',
    body: 'Rotating sessions protect active logins, and one button signs out every device whenever you need.',
    bodyHi: 'सुरक्षित सेशन आपके लॉगिन की रक्षा करते हैं, और ज़रूरत पड़ने पर एक बटन से सभी डिवाइस से लॉगआउट किया जा सकता है।',
  },
];

export function RoleSwitcher() {
  const { isHindi, t } = useI18n();
  const [role, setRole] = useState('manager');
  const activeRole = ROLES.find((r) => r.id === role) || ROLES[0];

  const menuItems = [
    { id: 'dashboard', label: t('nav.dashboard'), icon: LayoutDashboard, visible: true },
    { id: 'products', label: t('nav.products'), icon: Package, visible: true },
    { id: 'inventory', label: t('nav.inventory'), icon: Warehouse, visible: true, badge: '2' },
    { id: 'orders', label: t('nav.orders'), icon: ShoppingCart, visible: true },
    { id: 'customers', label: t('nav.customers'), icon: Users, visible: true },
    { id: 'ai-insights', label: t('nav.aiInsights'), icon: Sparkles, visible: can(role, 'ai:view') },
    { id: 'ai-chat', label: t('nav.aiAssistant'), icon: Bot, visible: can(role, 'ai:view') },
    { id: 'team', label: t('nav.team'), icon: UserCog, visible: can(role, 'team:manage') },
    { id: 'profile', label: t('nav.profile'), icon: Settings, visible: true },
  ];

  const visibleMenu = menuItems.filter((item) => item.visible);

  return (
    <section
      id="security"
      aria-labelledby="roles-heading"
      className="border-t border-vfl-ink/10 py-20 lg:py-28"
    >
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="max-w-2xl">
          <p className="text-sm font-bold uppercase tracking-wider text-vfl-accent">
            {isHindi ? 'भूमिकाएं और सुरक्षा' : 'Roles and security'}
          </p>
          <h2
            id="roles-heading"
            className="font-display mt-3 text-[2.25rem] font-bold leading-[1.08] tracking-[-0.02em] text-vfl-ink sm:text-5xl"
          >
            {isHindi ? 'आपकी टीम, आपके नियम' : 'Your team, your rules'}
          </h2>
          <p className="mt-4 text-[17px] leading-relaxed text-vfl-ink/78">
            {isHindi
              ? 'भूमिका (Role) बदलकर देखें कि VyaparFlow के नियमों के अनुसार हर सदस्य को कौन से मेनू और काम की अनुमति मिलती है।'
              : "Switch roles to see the exact sidebar items and actions allowed by VyaparFlow's permission rules."}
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
                className="rounded-2xl border border-vfl-ink/12 bg-vfl-card p-6"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FF6F61]/18 text-vfl-accent">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <h3 className="mt-4 text-lg font-bold text-vfl-ink">{isHindi ? card.titleHi : card.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-vfl-ink/78">{isHindi ? card.bodyHi : card.body}</p>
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
                    : 'border border-vfl-ink/15 bg-vfl-card text-vfl-ink hover:border-[#FF6F61]/55'
                }`}
              >
                {isHindi ? r.labelHi : r.label}
              </button>
            );
          })}
        </div>

        <Spotlight
          borderGlow
          className="mt-5 overflow-hidden rounded-3xl border border-vfl-ink/12 bg-vfl-card"
        >
          <div className="grid md:grid-cols-12">
            <div className="border-b border-vfl-ink/10 bg-vfl-inset/65 p-5 md:col-span-5 md:border-r md:border-b-0 lg:col-span-4">
              <div className="border-b border-vfl-ink/10 pb-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-vfl-ink/60">
                  {t('common.company')}
                </p>
                <p className="text-sm font-bold text-vfl-ink">Patel Wholesale Co.</p>
                <p className="mt-1 inline-flex rounded-full bg-[#FF6F61]/18 px-2 py-0.5 text-[11px] font-bold text-vfl-accent-soft">
                  {isHindi ? activeRole.labelHi : activeRole.label}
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
                          ? 'bg-[#FF6F61]/18 text-vfl-accent-soft'
                          : 'text-vfl-ink/82'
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
                <h3 className="font-display text-xl font-bold text-vfl-ink">
                  {isHindi ? `${activeRole.labelHi} अनुमतियाँ` : `${activeRole.label} permissions`}
                </h3>
                <span className="text-xs font-bold tabular-nums text-vfl-ink/65">
                  {isHindi
                    ? `${menuItems.length} में से ${visibleMenu.length} मेनू आइटम दिख रहे हैं`
                    : `${visibleMenu.length} of ${menuItems.length} menu items shown`}
                </span>
              </div>
              <p className="mt-1.5 text-sm leading-relaxed text-vfl-ink/78">
                {isHindi ? activeRole.summaryHi : activeRole.summary}
              </p>

              <ul className="mt-6 grid gap-3 sm:grid-cols-2">
                {ACTION_CHECKS.map((action) => {
                  const allowed = can(role, action.key);
                  return (
                    <li
                      key={action.key}
                      className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm ${
                        allowed
                          ? 'border-[#1F9D6B]/40 bg-[#1F9D6B]/14 text-vfl-ink'
                          : 'border-vfl-ink/10 bg-vfl-inset/45 text-vfl-ink/55'
                      }`}
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                          allowed
                            ? 'bg-[#1F9D6B] text-white'
                            : 'bg-vfl-ink/15 text-vfl-ink/60'
                        }`}
                      >
                        {allowed ? (
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </span>
                      <span className="font-bold">{isHindi ? action.labelHi : action.label}</span>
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
