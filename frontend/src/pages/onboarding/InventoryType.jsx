import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Boxes,
  Building,
  Check,
  Factory,
  PackageCheck,
  ShoppingBag,
  Sparkles,
  Store,
  Truck,
  Warehouse,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { authApi } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { useI18n } from '../../i18n/I18nContext';
import { getErrorMessage } from '../../utils/errors';
import { LoadingPage } from '../../components/LoadingPage';

const INVENTORY_TYPES = [
  {
    id: 'Track & manage Inventory',
    title: 'Track & manage Inventory',
    titleHi: 'स्टॉक ट्रैक और मैनेज करें',
    description: 'Real-time stock visibility, reorder alerts, SKU & batch/serial tracking',
    descriptionHi: 'रियल-टाइम स्टॉक जानकारी, रीऑर्डर अलर्ट, SKU और बैच/सीरियल ट्रैकिंग',
    badge: 'Most Popular',
    badgeHi: 'सबसे लोकप्रिय',
    icon: Truck,
  },
  {
    id: 'Manage warehouses',
    title: 'Manage warehouses & bins',
    titleHi: 'गोदाम और बिन मैनेज करें',
    description: 'Multi-location stock, inter-warehouse transfers, bin & zone tracking',
    descriptionHi: 'मल्टी-लोकेशन स्टॉक, गोदाम ट्रांसफ़र, बिन और ज़ोन ट्रैकिंग',
    icon: Warehouse,
  },
  {
    id: 'Sell across multiple channels',
    title: 'Sell across multiple channels',
    titleHi: 'कई चैनलों पर बेचें',
    description: 'List, sell, and fulfill orders across Shopify, Amazon, Flipkart & B2B',
    descriptionHi: 'Shopify, Amazon, Flipkart और B2B पर ऑर्डर लिस्ट, बेचें और पूरा करें',
    icon: ShoppingBag,
  },
  {
    id: 'Manufacture or assemble products',
    title: 'Manufacture or assemble products',
    titleHi: 'उत्पाद बनाएं या असेंबल करें',
    description: 'Bills of materials (BOM), kitting, assemblies & component tracking',
    descriptionHi: 'सामग्री बिल (BOM), किटिंग, असेंबली और कंपोनेंट ट्रैकिंग',
    icon: Factory,
  },
  {
    id: 'Purchase and Supplier management',
    title: 'Purchase & Supplier management',
    titleHi: 'खरीद और सप्लायर प्रबंधन',
    description: 'Purchase orders, vendor management, goods receipt (GRN) & receiving',
    descriptionHi: 'परचेज़ ऑर्डर, वेंडर प्रबंधन, माल प्राप्ति (GRN) और रिसीविंग',
    icon: PackageCheck,
  },
  {
    id: 'Wholesale & B2B distribution',
    title: 'Wholesale & B2B distribution',
    titleHi: 'थोक और B2B वितरण',
    description: 'Bulk tier pricing, GST invoicing, dispatch tracking & credit control',
    descriptionHi: 'थोक मूल्य, GST बिलिंग, डिस्पैच ट्रैकिंग और क्रेडिट नियंत्रण',
    icon: Building,
  },
  {
    id: 'Retail & POS billing',
    title: 'Retail & quick counter billing',
    titleHi: 'रिटेल और तेज़ काउंटर बिलिंग',
    description: 'Fast walk-in checkout, returns handling, barcode & receipt workflows',
    descriptionHi: 'तेज़ वॉक-इन चेकआउट, रिटर्न, बारकोड और रसीद वर्कफ़्लो',
    icon: Store,
  },
  {
    id: 'Something else',
    title: 'Something else / Custom setup',
    titleHi: 'कुछ और / कस्टम सेटअप',
    description: 'Looking for flexibility? Explore all VyaparFlow inventory & order tools',
    descriptionHi: 'लचीलापन चाहिए? VyaparFlow के सभी स्टॉक और ऑर्डर टूल देखें',
    icon: Boxes,
  },
];

const EXTRA_CAPABILITIES = [
  'Low-stock automated alerts',
  'GST / Tax-ready invoicing',
  'Barcode & SKU labeling',
  'Customer order history',
  'Immutable stock ledger',
  'Multi-user team roles',
];

const SKU_SCALES = ['Under 100 SKUs', '100 – 1,000 SKUs', '1,000 – 10,000 SKUs', '10,000+ SKUs'];

const SALES_CHANNELS = ['Walk-in / Counter', 'B2B Wholesale', 'Own Online Store', 'Marketplaces'];

export function InventoryType() {
  const { user, setUser } = useAuth();
  const { isHindi } = useI18n();
  const navigate = useNavigate();

  const org = user?.organization || {};
  const [selectedType, setSelectedType] = useState(org.inventoryType || 'Track & manage Inventory');
  const [capabilities, setCapabilities] = useState(
    org.inventoryCapabilities?.length ? org.inventoryCapabilities : ['Low-stock automated alerts', 'Immutable stock ledger']
  );
  const [skuScale, setSkuScale] = useState(org.skuScale || '100 – 1,000 SKUs');
  const [salesChannels, setSalesChannels] = useState(
    org.salesChannels?.length ? org.salesChannels : ['Walk-in / Counter', 'B2B Wholesale']
  );
  const [launching, setLaunching] = useState(false);

  useEffect(() => {
    document.title = 'Choose Inventory Type — VyaparFlow';
  }, []);

  const mutation = useMutation({
    mutationFn: (payload) => authApi.saveOnboardingInventory(payload),
    onSuccess: (updated) => {
      setLaunching(true);
      setTimeout(() => {
        setUser(updated);
        toast.success('Workspace ready!');
        navigate('/dashboard', { replace: true });
      }, 900);
    },
    onError: (err) => {
      setLaunching(false);
      toast.error(getErrorMessage(err));
    },
  });

  const toggleItem = (list, setList, item) => {
    setList(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  };

  if (launching) {
    return (
      <LoadingPage
        title="Launching your workspace"
        subtitle={`Tailoring ${user?.tenantName || 'your organization'} for ${selectedType}...`}
        steps={[
          { label: 'Email address verified', done: true },
          { label: 'Organization profile configured', done: true },
          { label: 'Setting up inventory dashboard & ledger', done: false },
        ]}
      />
    );
  }

  return (
    <div className="mx-auto max-w-4xl">
      <div className="card p-6 shadow-md sm:p-8">
        <div className="mb-6">
          <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-indigo-50 dark:bg-indigo-500/15 px-3 py-1 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
            <Sparkles className="h-3.5 w-3.5" />
            {isHindi ? 'अंतिम चरण' : 'Final Step'}
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {isHindi ? 'आप VyaparFlow का उपयोग किसके लिए करेंगे?' : 'What will you be using VyaparFlow for?'}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {isHindi
              ? 'अपना मुख्य इन्वेंटरी वर्कफ़्लो और वैकल्पिक टूल चुनें — हम आपका कार्यक्षेत्र उसी अनुसार तैयार करेंगे।'
              : 'Pick your primary inventory workflow and optional tools — we will tailor your workspace to match.'}
          </p>
        </div>

        {/* Primary Inventory Type Grid */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {INVENTORY_TYPES.map((item) => {
            const Icon = item.icon;
            const selected = selectedType === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedType(item.id)}
                className={`group flex items-center justify-between gap-4 rounded-xl border p-4 text-left transition ${
                  selected
                    ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-500/15 ring-2 ring-indigo-600/15'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-slate-50/60 dark:hover:bg-slate-800/50'
                }`}
              >
                <div className="flex items-start gap-3.5">
                  <span
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition ${
                      selected
                        ? 'border-indigo-600 bg-indigo-600 text-white'
                        : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900'
                    }`}
                  >
                    {selected && <Check className="h-3 w-3" />}
                  </span>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {isHindi ? item.titleHi : item.title}
                      </span>
                      {item.badge && (
                        <span className="rounded-full bg-amber-100 dark:bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-800 dark:text-amber-300">
                          {isHindi ? item.badgeHi : item.badge}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      {isHindi ? item.descriptionHi : item.description}
                    </p>
                  </div>
                </div>

                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition ${
                    selected
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 group-hover:bg-slate-200/70 dark:group-hover:bg-slate-700'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </div>
              </button>
            );
          })}
        </div>

        {/* Extra Customization Options */}
        <div className="mt-8 space-y-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isHindi ? 'अतिरिक्त सुविधाएँ जिन्हें आप सक्षम करना चाहते हैं' : 'Additional features you want enabled'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {isHindi ? 'वे सभी चुनें जो आपके वर्कफ़्लो पर लागू होते हैं।' : 'Select all that apply to your workflow.'}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {EXTRA_CAPABILITIES.map((cap) => {
                const active = capabilities.includes(cap);
                return (
                  <button
                    key={cap}
                    type="button"
                    onClick={() => toggleItem(capabilities, setCapabilities, cap)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                      active
                        ? 'border-indigo-600 bg-indigo-600 text-white'
                        : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-slate-400'
                    }`}
                  >
                    {active && <Check className="h-3 w-3" />}
                    {cap}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isHindi ? 'अनुमानित कैटलॉग आकार' : 'Expected catalog size'}
              </h3>
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                {SKU_SCALES.map((scale) => {
                  const active = skuScale === scale;
                  return (
                    <button
                      key={scale}
                      type="button"
                      onClick={() => setSkuScale(scale)}
                      className={`rounded-lg border px-3 py-2 text-left text-xs font-medium transition ${
                        active
                          ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      {scale}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isHindi ? 'बिक्री चैनल' : 'Sales channels'}
              </h3>
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                {SALES_CHANNELS.map((ch) => {
                  const active = salesChannels.includes(ch);
                  return (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => toggleItem(salesChannels, setSalesChannels, ch)}
                      className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 text-left text-xs font-medium transition ${
                        active
                          ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <span
                        className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${
                          active ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 dark:border-slate-700'
                        }`}
                      >
                        {active && <Check className="h-2.5 w-2.5" />}
                      </span>
                      <span className="truncate">{ch}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800 pt-5">
          <button
            type="button"
            onClick={() => navigate('/onboarding/organization')}
            disabled={mutation.isPending}
            className="btn-secondary"
          >
            <ArrowLeft className="h-4 w-4" />
            {isHindi ? 'वापस जाएं' : 'Go Back'}
          </button>

          <div className="flex items-center gap-4">
            <button
              type="button"
              disabled={mutation.isPending}
              onClick={() => mutation.mutate({ skip: true })}
              className="text-sm font-medium text-slate-500 dark:text-slate-400 underline-offset-4 hover:text-slate-700 dark:hover:text-slate-300 hover:underline"
            >
              {isHindi ? 'अभी छोड़ें' : 'Skip for Now'}
            </button>
            <button
              type="button"
              disabled={mutation.isPending}
              onClick={() =>
                mutation.mutate({
                  inventoryType: selectedType,
                  inventoryCapabilities: capabilities,
                  skuScale,
                  salesChannels,
                  skip: false,
                })
              }
              className="btn-primary px-6 py-2.5"
            >
              {mutation.isPending
                ? (isHindi ? 'सेव हो रहा है...' : 'Saving...')
                : (isHindi ? 'पूरा करें और लॉन्च करें' : 'Finish & Launch')}
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
