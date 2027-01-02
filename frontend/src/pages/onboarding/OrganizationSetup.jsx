import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useMutation } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Building2, Globe, MapPin, Plus, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { authApi } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { useI18n } from '../../i18n/I18nContext';
import { getErrorMessage } from '../../utils/errors';
import { FormField } from '../../components/FormField';

const INDUSTRIES = [
  'Retail & E-commerce',
  'Wholesale & Distribution',
  'Manufacturing & Assembly',
  'Electronics & Hardware',
  'Food & Beverage',
  'Healthcare & Pharmaceuticals',
  'Apparel & Fashion',
  'Automotive & Spare Parts',
  'Logistics & 3PL Warehousing',
  'Construction & Building Materials',
  'Other',
];

const BUSINESS_SIZES = ['Solo / Micro (1)', 'Small (2–20)', 'Medium (21–100)', 'Enterprise (100+)'];

const COUNTRIES = ['India', 'United States', 'United Kingdom', 'United Arab Emirates', 'Singapore', 'Canada', 'Australia', 'Germany', 'Other'];

const INDIAN_STATES = [
  'Andhra Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh', 'Delhi', 'Goa', 'Gujarat',
  'Haryana', 'Himachal Pradesh', 'Jammu & Kashmir', 'Jharkhand', 'Karnataka', 'Kerala',
  'Madhya Pradesh', 'Maharashtra', 'Odisha', 'Punjab', 'Rajasthan', 'Tamil Nadu', 'Telangana',
  'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
];

const CURRENCIES = [
  { code: 'INR', label: 'INR (₹) — Indian Rupee' },
  { code: 'USD', label: 'USD ($) — US Dollar' },
  { code: 'EUR', label: 'EUR (€) — Euro' },
  { code: 'GBP', label: 'GBP (£) — British Pound' },
  { code: 'AED', label: 'AED — UAE Dirham' },
  { code: 'SGD', label: 'SGD ($) — Singapore Dollar' },
  { code: 'AUD', label: 'AUD ($) — Australian Dollar' },
];

const LANGUAGES = ['English (India)', 'English (US)', 'English (UK)', 'Hindi'];

const TIMEZONES = [
  'Asia/Kolkata',
  'America/New_York',
  'America/Los_Angeles',
  'Europe/London',
  'Asia/Dubai',
  'Asia/Singapore',
  'Australia/Sydney',
  'Europe/Berlin',
  'UTC',
];

const FISCAL_YEARS = [
  'April - March',
  'January - December',
  'July - June',
  'October - September',
];

const VALUATION_METHODS = ['FIFO', 'Weighted Average', 'LIFO'];

export function OrganizationSetup() {
  const { user, setUser } = useAuth();
  const { isHindi } = useI18n();
  const navigate = useNavigate();
  const [showAddress, setShowAddress] = useState(
    Boolean(user?.organization?.addressLine1 || user?.organization?.city || user?.organization?.postalCode)
  );

  useEffect(() => {
    document.title = 'Organization Profile — VyaparFlow';
  }, []);

  const detectedTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const defaultTz = TIMEZONES.includes(detectedTz) ? detectedTz : 'Asia/Kolkata';
  const today = new Date().toISOString().slice(0, 10);

  const org = user?.organization || {};

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm({
    defaultValues: {
      organizationName: org.name || user?.tenantName || '',
      legalName: org.legalName || '',
      industry: org.industry || 'Retail & E-commerce',
      businessSize: org.businessSize || 'Small (2–20)',
      taxId: org.taxId || '',
      website: org.website || '',
      country: org.country || 'India',
      state: org.state || '',
      city: org.city || '',
      addressLine1: org.addressLine1 || '',
      addressLine2: org.addressLine2 || '',
      postalCode: org.postalCode || '',
      currency: org.currency || 'INR',
      language: org.language || 'English (India)',
      timezone: org.timezone || defaultTz,
      inventoryStartDate: org.inventoryStartDate || today,
      fiscalYear: org.fiscalYear || 'April - March',
      valuationMethod: org.valuationMethod || 'FIFO',
    },
  });

  const selectedCountry = watch('country');

  const mutation = useMutation({
    mutationFn: (payload) => authApi.saveOnboardingOrganization(payload),
    onSuccess: (updated) => {
      setUser(updated);
      toast.success('Organization profile saved');
      navigate('/onboarding/inventory-type');
    },
    onError: (err) => {
      toast.error(getErrorMessage(err));
    },
  });

  const onSubmit = (values) => {
    mutation.mutate({
      organizationName: values.organizationName.trim(),
      legalName: values.legalName.trim(),
      industry: values.industry,
      businessSize: values.businessSize,
      taxId: values.taxId.trim(),
      website: values.website.trim(),
      country: values.country,
      state: values.state.trim(),
      city: values.city.trim(),
      addressLine1: values.addressLine1.trim(),
      addressLine2: values.addressLine2.trim(),
      postalCode: values.postalCode.trim(),
      currency: values.currency,
      language: values.language,
      timezone: values.timezone,
      inventoryStartDate: values.inventoryStartDate,
      fiscalYear: values.fiscalYear,
      valuationMethod: values.valuationMethod,
    });
  };

  return (
    <div className="mx-auto max-w-3xl">
      <form onSubmit={handleSubmit(onSubmit)} className="card overflow-hidden shadow-md">
        <div className="border-t-4 border-indigo-600 px-6 pt-7 pb-5 text-center sm:px-8">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {isHindi ? 'अपनी संगठन प्रोफ़ाइल सेट अप करें' : 'Set up your organization profile'}
          </h1>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            {isHindi
              ? 'अपनी कंपनी की पहचान, टैक्स विवरण, क्षेत्रीय सेटिंग्स और अकाउंटिंग पसंद कस्टमाइज़ करें।'
              : 'Customize your company identity, tax details, regional defaults, and accounting preferences.'}
          </p>
        </div>

        <div className="space-y-8 px-6 pb-8 sm:px-8">
          {/* Section 1: Organizational Details */}
          <section>
            <div className="mb-4 flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
              <Building2 className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {isHindi ? 'संगठन विवरण' : 'Organizational Details'}
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <FormField
                  label={isHindi ? 'संगठन का नाम *' : 'Organization Name *'}
                  type="text"
                  placeholder={isHindi ? 'उदा. शर्मा डिस्ट्रीब्यूटर्स प्रा. लि.' : 'e.g. Sharma Distributors Pvt. Ltd.'}
                  error={errors.organizationName?.message}
                  {...register('organizationName', {
                    required: isHindi ? 'आवश्यक' : 'Required',
                    minLength: { value: 2, message: isHindi ? 'कम से कम 2 अक्षर' : 'At least 2 characters' },
                  })}
                />
              </div>

              <FormField
                label={isHindi ? 'कानूनी / पंजीकृत नाम' : 'Legal / Registered Name'}
                type="text"
                placeholder={isHindi ? 'वैकल्पिक कानूनी इकाई नाम' : 'Optional legal entity name'}
                error={errors.legalName?.message}
                {...register('legalName')}
              />

              <FormField
                label={isHindi ? 'उद्योग *' : 'Industry *'}
                as="select"
                error={errors.industry?.message}
                {...register('industry', { required: isHindi ? 'आवश्यक' : 'Required' })}
              >
                {INDUSTRIES.map((ind) => (
                  <option key={ind} value={ind}>
                    {ind}
                  </option>
                ))}
              </FormField>

              <FormField
                label={isHindi ? 'बिज़नेस का आकार' : 'Business Size'}
                as="select"
                error={errors.businessSize?.message}
                {...register('businessSize')}
              >
                {BUSINESS_SIZES.map((sz) => (
                  <option key={sz} value={sz}>
                    {sz}
                  </option>
                ))}
              </FormField>

              <FormField
                label={isHindi ? 'GSTIN / टैक्स ID / VAT' : 'GSTIN / Tax ID / VAT'}
                type="text"
                placeholder="e.g. 27AABCU9603R1ZM"
                error={errors.taxId?.message}
                {...register('taxId')}
              />

              <div className="sm:col-span-2">
                <FormField
                  label={isHindi ? 'वेबसाइट' : 'Website'}
                  type="text"
                  placeholder="https://yourcompany.com"
                  error={errors.website?.message}
                  {...register('website')}
                />
              </div>
            </div>
          </section>

          {/* Section 2: Location & Address */}
          <section>
            <div className="mb-4 flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
              <MapPin className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {isHindi ? 'स्थान और पता' : 'Location & Address'}
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                label={isHindi ? 'देश / क्षेत्र *' : 'Country / Region *'}
                as="select"
                error={errors.country?.message}
                {...register('country', { required: isHindi ? 'आवश्यक' : 'Required' })}
              >
                {COUNTRIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </FormField>

              {selectedCountry === 'India' ? (
                <FormField
                  label={isHindi ? 'राज्य / प्रांत' : 'State / Province'}
                  as="select"
                  error={errors.state?.message}
                  {...register('state')}
                >
                  <option value="">{isHindi ? 'राज्य चुनें...' : 'Select state...'}</option>
                  {INDIAN_STATES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </FormField>
              ) : (
                <FormField
                  label="State / Province"
                  type="text"
                  placeholder="State or province"
                  error={errors.state?.message}
                  {...register('state')}
                />
              )}
            </div>

            {!showAddress ? (
              <button
                type="button"
                onClick={() => setShowAddress(true)}
                className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-500"
              >
                <Plus className="h-4 w-4" />
                {isHindi ? 'संगठन का पता जोड़ें' : 'Add Organization Address'}
              </button>
            ) : (
              <div className="mt-4 grid grid-cols-1 gap-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <FormField
                    label="Street Address"
                    type="text"
                    placeholder="Plot / Building / Street"
                    error={errors.addressLine1?.message}
                    {...register('addressLine1')}
                  />
                </div>
                <div className="sm:col-span-2">
                  <FormField
                    label="Address Line 2"
                    type="text"
                    placeholder="Area, landmark, or suite"
                    error={errors.addressLine2?.message}
                    {...register('addressLine2')}
                  />
                </div>
                <FormField
                  label="City"
                  type="text"
                  placeholder="e.g. Mumbai"
                  error={errors.city?.message}
                  {...register('city')}
                />
                <FormField
                  label="PIN / Postal Code"
                  type="text"
                  placeholder="e.g. 400001"
                  error={errors.postalCode?.message}
                  {...register('postalCode')}
                />
              </div>
            )}
          </section>

          {/* Section 3: Regional & Accounting Settings */}
          <section>
            <div className="mb-4 flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
              <Globe className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {isHindi ? 'क्षेत्रीय और इन्वेंटरी सेटिंग्स' : 'Regional & Inventory Settings'}
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                label={isHindi ? 'मुद्रा (Currency) *' : 'Currency *'}
                as="select"
                error={errors.currency?.message}
                {...register('currency', { required: isHindi ? 'आवश्यक' : 'Required' })}
              >
                {CURRENCIES.map((cur) => (
                  <option key={cur.code} value={cur.code}>
                    {cur.label}
                  </option>
                ))}
              </FormField>

              <FormField
                label={isHindi ? 'भाषा (Language) *' : 'Language *'}
                as="select"
                error={errors.language?.message}
                {...register('language', { required: isHindi ? 'आवश्यक' : 'Required' })}
              >
                {LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </FormField>

              <div className="sm:col-span-2">
                <FormField
                  label={isHindi ? 'समय क्षेत्र (Time Zone) *' : 'Time Zone *'}
                  as="select"
                  error={errors.timezone?.message}
                  {...register('timezone', { required: isHindi ? 'आवश्यक' : 'Required' })}
                >
                  {TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </FormField>
              </div>

              <FormField
                label={isHindi ? 'इन्वेंटरी प्रारंभ तिथि *' : 'Inventory Start Date *'}
                type="date"
                hint={isHindi ? 'शुरुआती स्टॉक और मूल्यांकन ट्रैक करने की तारीख' : 'Starting date for tracking opening stock & valuation'}
                error={errors.inventoryStartDate?.message}
                {...register('inventoryStartDate', { required: isHindi ? 'आवश्यक' : 'Required' })}
              />

              <FormField
                label={isHindi ? 'वित्तीय वर्ष (Fiscal Year) *' : 'Fiscal Year *'}
                as="select"
                error={errors.fiscalYear?.message}
                {...register('fiscalYear', { required: isHindi ? 'आवश्यक' : 'Required' })}
              >
                {FISCAL_YEARS.map((fy) => (
                  <option key={fy} value={fy}>
                    {fy}
                  </option>
                ))}
              </FormField>

              <div className="sm:col-span-2">
                <FormField
                  label={isHindi ? 'स्टॉक मूल्यांकन विधि' : 'Stock Valuation Method'}
                  as="select"
                  hint={isHindi ? 'बेचे गए माल की लागत और स्टॉक मूल्य की गणना कैसे की जाती है' : 'How cost of goods sold and stock value are calculated'}
                  error={errors.valuationMethod?.message}
                  {...register('valuationMethod')}
                >
                  {VALUATION_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </FormField>
              </div>
            </div>
          </section>

          <div className="rounded-xl border border-indigo-100 dark:border-indigo-500/30 bg-indigo-50/50 dark:bg-indigo-500/15 p-4 text-xs text-slate-600 dark:text-slate-400">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
              <div className="space-y-1">
                <p className="font-semibold text-slate-800 dark:text-slate-200">{isHindi ? 'जानने योग्य' : 'Good to know'}</p>
                <p>
                  {isHindi
                    ? 'आप प्रोफ़ाइल और सेटिंग्स से किसी भी समय इन संगठन प्राथमिकताओं को अपडेट कर सकते हैं। मुद्रा और वित्तीय वर्ष सभी बिल, ऑर्डर और विश्लेषण पर लागू होते हैं।'
                    : 'You can update these organization preferences anytime from Profile & Settings. Currency and fiscal year apply across invoices, orders, and analytics.'}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800 pt-5">
            <button
              type="button"
              onClick={() => navigate('/onboarding/verify-email')}
              className="btn-secondary"
            >
              <ArrowLeft className="h-4 w-4" />
              {isHindi ? 'वापस जाएं' : 'Go Back'}
            </button>

            <button
              type="submit"
              disabled={mutation.isPending}
              className="btn-primary px-6 py-2.5"
            >
              {mutation.isPending
                ? (isHindi ? 'सेव हो रहा है...' : 'Saving...')
                : (isHindi ? 'सेव करें और आगे बढ़ें' : 'Save & Continue')}
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
