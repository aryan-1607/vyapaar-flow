import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useMutation } from '@tanstack/react-query';
import { Building2, Camera, Check, KeyRound, Languages, LogOut, Moon, Sun, Trash2, User } from 'lucide-react';
import toast from 'react-hot-toast';
import { authApi } from '../../api/endpoints';
import { setToken } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { useTheme } from '../../theme/ThemeContext';
import { useI18n } from '../../i18n/I18nContext';
import { getErrorMessage } from '../../utils/errors';
import { PageHeader } from '../../components/PageHeader';
import { FormField } from '../../components/FormField';
import { StatusBadge } from '../../components/StatusBadge';

function getInitials(name) {
  return (name || 'U')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
}

// Client-side square resize so uploaded photos stay lightweight (~15-40KB)
function resizeImageToDataUrl(file, maxSize = 200) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = maxSize;
        canvas.height = maxSize;
        const ctx = canvas.getContext('2d');
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, maxSize, maxSize);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => reject(new Error('Invalid image file'));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}

export function Profile() {
  const { user, setUser, refreshUser, logoutAll } = useAuth();
  const { theme, setTheme, savingTheme } = useTheme();
  const { lang, setLang, isHindi, t } = useI18n();
  const navigate = useNavigate();
  const fileInputRef = useRef(null);
  const [avatarPreview, setAvatarPreview] = useState(user?.avatarUrl || '');
  const [loggingOutAll, setLoggingOutAll] = useState(false);

  const canEditCompany = ['owner', 'admin'].includes(user?.role);

  useEffect(() => {
    document.title = 'Profile & Settings — VyaparFlow';
  }, []);

  // Personal info form
  const personalForm = useForm({
    defaultValues: {
      name: user?.name || '',
      email: user?.email || '',
      phone: user?.phone || '',
      jobTitle: user?.jobTitle || '',
      bio: user?.bio || '',
      avatarUrl: user?.avatarUrl || '',
    },
  });

  useEffect(() => {
    if (user) {
      personalForm.reset({
        name: user.name || '',
        email: user.email || '',
        phone: user.phone || '',
        jobTitle: user.jobTitle || '',
        bio: user.bio || '',
        avatarUrl: user.avatarUrl || '',
      });
      setAvatarPreview(user.avatarUrl || '');
    }
  }, [user, personalForm]);

  const personalMutation = useMutation({
    mutationFn: (payload) => authApi.updateProfile(payload),
    onSuccess: (updated) => {
      setUser(updated);
      if (updated?.pendingEmail) {
        toast.success(`Profile saved! Verify ${updated.pendingEmail} to complete your email change.`);
      } else {
        toast.success('Profile updated');
      }
    },
    onError: (err) => {
      toast.error(getErrorMessage(err));
    },
  });

  // Company form
  const companyForm = useForm({
    defaultValues: { companyName: user?.tenantName || '' },
  });

  useEffect(() => {
    if (user) {
      companyForm.reset({ companyName: user.tenantName || '' });
    }
  }, [user, companyForm]);

  const companyMutation = useMutation({
    mutationFn: (payload) => authApi.updateProfile(payload),
    onSuccess: (updated) => {
      setUser(updated);
      toast.success('Company details updated');
    },
    onError: (err) => {
      toast.error(getErrorMessage(err));
    },
  });

  // Password form
  const passwordForm = useForm({
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });

  const passwordMutation = useMutation({
    mutationFn: (payload) => authApi.changePassword(payload),
    onSuccess: async (res) => {
      // F8: Keep current browser logged in with the freshly rotated access token
      if (res?.token) setToken(res.token);
      toast.success('Password updated. Other devices have been signed out.');
      passwordForm.reset({ currentPassword: '', newPassword: '', confirmPassword: '' });
      await refreshUser();
    },
    onError: (err) => {
      // F2: Show wrong current password directly under the field without logging out
      if (err?.code === 'WRONG_CURRENT_PASSWORD') {
        passwordForm.setError('currentPassword', {
          type: 'server',
          message: 'Your current password is incorrect.',
        });
      }
      toast.error(getErrorMessage(err));
    },
  });

  const handleLogoutAll = async () => {
    setLoggingOutAll(true);
    try {
      await logoutAll();
      toast.success('Signed out from all devices');
      navigate('/', { replace: true });
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setLoggingOutAll(false);
    }
  };

  const handleAvatarFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const allowedTypes = ['image/png', 'image/jpeg', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      toast.error('Please select a PNG, JPG, or WebP image');
      return;
    }
    if (file.size > 1.5 * 1024 * 1024) {
      toast.error('Image must be 1.5 MB or smaller');
      return;
    }
    try {
      const dataUrl = await resizeImageToDataUrl(file);
      setAvatarPreview(dataUrl);
      personalForm.setValue('avatarUrl', dataUrl, { shouldDirty: true });
    } catch {
      toast.error('Could not load image');
    }
  };

  const onPersonalSubmit = (values) => {
    personalMutation.mutate({
      name: values.name.trim(),
      email: values.email.trim(),
      phone: values.phone.trim(),
      jobTitle: values.jobTitle.trim(),
      bio: values.bio.trim(),
      avatarUrl: values.avatarUrl.trim(),
    });
  };

  const onCompanySubmit = (values) => {
    companyMutation.mutate({ companyName: values.companyName.trim() });
  };

  const onPasswordSubmit = (values) => {
    passwordMutation.mutate({
      currentPassword: values.currentPassword || undefined,
      newPassword: values.newPassword,
    });
  };

  const handleThemeChange = async (nextTheme) => {
    if (theme === nextTheme || savingTheme) return;
    try {
      await setTheme(nextTheme);
      toast.success(`Switched to ${nextTheme} mode`);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const newPwdValue = passwordForm.watch('newPassword');

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        title={isHindi ? 'प्रोफ़ाइल और सेटिंग्स' : 'Profile & Settings'}
        subtitle={
          isHindi
            ? 'अपनी दिखावट, व्यक्तिगत विवरण, कंपनी की जानकारी और पासवर्ड मैनेज करें'
            : 'Manage your appearance, personal details, company info, and password'
        }
      />

      {/* Summary Banner */}
      <div className="card flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="flex items-center gap-4">
          {avatarPreview ? (
            <img
              src={avatarPreview}
              alt={user?.name}
              className="h-16 w-16 rounded-full border border-slate-200 object-cover dark:border-slate-700"
            />
          ) : (
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-indigo-100 text-lg font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
              {getInitials(user?.name)}
            </div>
          )}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">{user?.name}</h2>
              <StatusBadge value={user?.role} />
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {user?.email}
              {user?.jobTitle ? ` · ${user.jobTitle}` : ''}
            </p>
            {user?.linkedProviders?.length > 0 && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-slate-400 dark:text-slate-500">Connected:</span>
                {user.linkedProviders.map((p) => (
                  <span
                    key={p}
                    className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium capitalize text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  >
                    {p}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Language Settings */}
      <section className="card p-6" aria-labelledby="language-heading">
        <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Languages className="h-4 w-4 text-indigo-500" />
            <h3 id="language-heading" className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t('profile.language')}
            </h3>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {isHindi ? 'वर्तमान: हिन्दी' : 'Current: English'}
          </span>
        </div>
        <p className="mb-4 text-sm text-slate-500 dark:text-slate-400">
          {t('profile.languageDesc')}
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setLang('en')}
            aria-pressed={lang === 'en'}
            className={`flex items-center justify-between rounded-xl border p-4 text-left transition ${
              lang === 'en'
                ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-600/20 dark:border-indigo-500 dark:bg-indigo-950/40'
                : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800/60'
            }`}
          >
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">English</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Default interface language</p>
            </div>
            {lang === 'en' && <Check className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />}
          </button>
          <button
            type="button"
            onClick={() => setLang('hi')}
            aria-pressed={lang === 'hi'}
            className={`flex items-center justify-between rounded-xl border p-4 text-left transition ${
              lang === 'hi'
                ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-600/20 dark:border-indigo-500 dark:bg-indigo-950/40'
                : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800/60'
            }`}
          >
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">हिन्दी (Hindi)</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">छोटे व्यापारियों के लिए सरल हिन्दी</p>
            </div>
            {lang === 'hi' && <Check className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />}
          </button>
        </div>
      </section>

      {/* Appearance / Theme Settings */}
      <section className="card p-6" aria-labelledby="appearance-heading">
        <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            {theme === 'dark' ? (
              <Moon className="h-4 w-4 text-indigo-500" />
            ) : (
              <Sun className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            )}
            <div>
              <h3 id="appearance-heading" className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {isHindi ? 'दिखावट और थीम' : 'Appearance & Theme'}
              </h3>
            </div>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {savingTheme
              ? t('common.saving')
              : isHindi
                ? `वर्तमान: ${theme === 'dark' ? 'डार्क मोड' : 'लाइट मोड'}`
                : `Current: ${theme === 'dark' ? 'Dark mode' : 'Light mode'}`}
          </span>
        </div>

        <p className="mb-4 text-sm text-slate-500 dark:text-slate-400">
          {isHindi
            ? 'लाइट और डार्क मोड के बीच चुनें। आपकी पसंद भविष्य के लिए सेव की जाती है।'
            : 'Choose between light and dark mode. Your preference is saved to your account for future sessions.'}
        </p>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            disabled={savingTheme}
            onClick={() => handleThemeChange('light')}
            aria-pressed={theme === 'light'}
            className={`flex items-center justify-between rounded-xl border p-4 text-left transition ${
              theme === 'light'
                ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-600/20 dark:border-indigo-500 dark:bg-indigo-950/40'
                : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/60 dark:hover:border-slate-600 dark:hover:bg-slate-800'
            }`}
          >
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-100 text-amber-600 dark:bg-amber-900/40 dark:text-amber-300">
                <Sun className="h-5 w-5" />
              </span>
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {isHindi ? 'लाइट मोड' : 'Light mode'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isHindi ? 'उजला कार्यक्षेत्र थीम' : 'Warm daylight workspace'}
                </p>
              </div>
            </div>
            {theme === 'light' && (
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-white">
                <Check className="h-3.5 w-3.5" />
              </span>
            )}
          </button>

          <button
            type="button"
            disabled={savingTheme}
            onClick={() => handleThemeChange('dark')}
            aria-pressed={theme === 'dark'}
            className={`flex items-center justify-between rounded-xl border p-4 text-left transition ${
              theme === 'dark'
                ? 'border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-500/20 dark:border-indigo-400 dark:bg-indigo-950/50'
                : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/60 dark:hover:border-slate-600 dark:hover:bg-slate-800'
            }`}
          >
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-indigo-300">
                <Moon className="h-5 w-5" />
              </span>
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {isHindi ? 'डार्क मोड' : 'Dark mode'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isHindi ? 'कम रोशनी वाला कार्यक्षेत्र थीम' : 'Default low-light workspace'}
                </p>
              </div>
            </div>
            {theme === 'dark' && (
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-white">
                <Check className="h-3.5 w-3.5" />
              </span>
            )}
          </button>
        </div>
      </section>

      {/* Personal Information */}
      <form onSubmit={personalForm.handleSubmit(onPersonalSubmit)} className="card p-6">
        <div className="mb-5 flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          <User className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {isHindi ? 'व्यक्तिगत जानकारी' : 'Personal information'}
          </h3>
        </div>

        {/* Avatar controls */}
        <div className="mb-5 flex flex-wrap items-center gap-4 rounded-lg bg-slate-50 dark:bg-slate-800/50 p-4">
          {avatarPreview ? (
            <img
              src={avatarPreview}
              alt="Avatar preview"
              className="h-14 w-14 rounded-full border border-slate-200 dark:border-slate-800 object-cover"
            />
          ) : (
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-indigo-100 dark:bg-indigo-500/15 text-base font-bold text-indigo-700 dark:text-indigo-300">
              {getInitials(personalForm.watch('name'))}
            </div>
          )}

          <div className="flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleAvatarFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="btn-secondary px-3 py-1.5 text-xs"
              >
                <Camera className="h-3.5 w-3.5" />
                {isHindi ? 'फ़ोटो अपलोड करें' : 'Upload photo'}
              </button>
              {avatarPreview && (
                <button
                  type="button"
                  onClick={() => {
                    setAvatarPreview('');
                    personalForm.setValue('avatarUrl', '', { shouldDirty: true });
                  }}
                  className="btn-secondary px-3 py-1.5 text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/15"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {isHindi ? 'हटाएं' : 'Remove'}
                </button>
              )}
            </div>
            <FormField
              label=""
              aria-label="Avatar image URL"
              type="text"
              placeholder="Or paste an image URL (https://...)"
              error={personalForm.formState.errors.avatarUrl?.message}
              {...personalForm.register('avatarUrl', {
                onChange: (e) => setAvatarPreview(e.target.value),
              })}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <FormField
            label={isHindi ? 'पूरा नाम' : 'Full name'}
            type="text"
            error={personalForm.formState.errors.name?.message}
            {...personalForm.register('name', {
              required: isHindi ? 'आवश्यक' : 'Required',
              minLength: { value: 2, message: isHindi ? 'कम से कम 2 अक्षर' : 'At least 2 characters' },
              maxLength: { value: 100, message: isHindi ? 'अधिकतम 100 अक्षर' : 'Max 100 characters' },
            })}
          />

          <div>
            <FormField
              label={isHindi ? 'ईमेल' : 'Email'}
              type="email"
              hint={
                isHindi
                  ? 'ईमेल बदलने पर नए पते पर सत्यापन कोड भेजा जाता है।'
                  : 'Changing your email sends a verification code to the new address.'
              }
              error={personalForm.formState.errors.email?.message}
              {...personalForm.register('email', {
                required: isHindi ? 'आवश्यक' : 'Required',
                pattern: {
                  value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
                  message: isHindi ? 'सही ईमेल पता दर्ज करें' : 'Enter a valid email address',
                },
              })}
            />
            {user?.pendingEmail && (
              <p className="mt-1.5 text-xs text-amber-700 dark:text-amber-300">
                Pending verification for <strong>{user.pendingEmail}</strong>.{' '}
                <Link to="/onboarding/verify-email" className="font-semibold underline">
                  Verify now
                </Link>
              </p>
            )}
          </div>

          <FormField
            label={isHindi ? 'फ़ोन नंबर' : 'Phone'}
            type="text"
            placeholder="+91 98765 43210"
            error={personalForm.formState.errors.phone?.message}
            {...personalForm.register('phone', {
              maxLength: { value: 30, message: isHindi ? 'अधिकतम 30 अक्षर' : 'Max 30 characters' },
            })}
          />

          <FormField
            label={isHindi ? 'पद / डेज़िग्नेशन' : 'Job title / Designation'}
            type="text"
            placeholder={isHindi ? 'उदा. ऑपरेशंस मैनेजर' : 'e.g. Operations Manager'}
            error={personalForm.formState.errors.jobTitle?.message}
            {...personalForm.register('jobTitle', {
              maxLength: { value: 100, message: isHindi ? 'अधिकतम 100 अक्षर' : 'Max 100 characters' },
            })}
          />

          <div className="md:col-span-2">
            <FormField
              label={isHindi ? 'बायो / परिचय' : 'Bio / About'}
              as="textarea"
              rows={3}
              placeholder={isHindi ? 'अपने बारे में कुछ बताएं...' : 'Tell us a bit about yourself...'}
              error={personalForm.formState.errors.bio?.message}
              {...personalForm.register('bio', {
                maxLength: { value: 500, message: isHindi ? 'अधिकतम 500 अक्षर' : 'Max 500 characters' },
              })}
            />
          </div>
        </div>

        <div className="mt-5 flex justify-end border-t border-slate-200 dark:border-slate-800 pt-4">
          <button type="submit" disabled={personalMutation.isPending} className="btn-primary">
            {personalMutation.isPending ? (isHindi ? 'सेव हो रहा है...' : 'Saving...') : (isHindi ? 'प्रोफ़ाइल सेव करें' : 'Save profile')}
          </button>
        </div>
      </form>

      {/* Company Information */}
      <form onSubmit={companyForm.handleSubmit(onCompanySubmit)} className="card p-6">
        <div className="mb-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {isHindi ? 'कंपनी की जानकारी' : 'Company information'}
            </h3>
          </div>
          <span className="rounded-full bg-indigo-50 dark:bg-indigo-500/15 px-2.5 py-0.5 text-xs font-semibold uppercase text-indigo-700 dark:text-indigo-300">
            {user?.plan || 'free'} plan
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <FormField
            label={isHindi ? 'कंपनी का नाम' : 'Company name'}
            type="text"
            disabled={!canEditCompany}
            hint={!canEditCompany ? (isHindi ? 'केवल ओनर या एडमिन कंपनी का नाम बदल सकते हैं।' : 'Only an owner or admin can change the company name.') : undefined}
            error={companyForm.formState.errors.companyName?.message}
            {...companyForm.register('companyName', {
              required: isHindi ? 'आवश्यक' : 'Required',
              minLength: { value: 2, message: isHindi ? 'कम से कम 2 अक्षर' : 'At least 2 characters' },
              maxLength: { value: 100, message: isHindi ? 'अधिकतम 100 अक्षर' : 'Max 100 characters' },
            })}
          />
          <div>
            <p className="mb-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
              {isHindi ? 'उद्योग और स्टॉक फोकस' : 'Industry & Inventory Focus'}
            </p>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-3 py-2 text-sm text-slate-700 dark:text-slate-300">
              <p className="font-medium text-slate-900 dark:text-slate-100">
                {user?.organization?.industry || 'Not configured'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {user?.organization?.inventoryType || 'General inventory'} · {user?.organization?.currency || 'INR'} · {user?.organization?.timezone || 'Asia/Kolkata'}
              </p>
            </div>
          </div>
        </div>

        {canEditCompany && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 pt-4">
            <Link to="/onboarding/organization" className="btn-secondary text-xs">
              {isHindi ? 'पूरा संगठन और स्टॉक सेटअप बदलें' : 'Edit Full Organization & Inventory Setup'}
            </Link>
            <button type="submit" disabled={companyMutation.isPending} className="btn-primary">
              {companyMutation.isPending ? (isHindi ? 'सेव हो रहा है...' : 'Saving...') : (isHindi ? 'कंपनी सेव करें' : 'Save company')}
            </button>
          </div>
        )}
      </form>

      {/* Change Password */}
      <form onSubmit={passwordForm.handleSubmit(onPasswordSubmit)} className="card p-6">
        <div className="mb-5 flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          <KeyRound className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {user?.hasPassword
              ? (isHindi ? 'पासवर्ड बदलें' : 'Change password')
              : (isHindi ? 'पासवर्ड सेट करें' : 'Set a password')}
          </h3>
        </div>

        {!user?.hasPassword && (
          <p className="mb-4 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50 dark:bg-blue-500/15 px-3.5 py-2.5 text-xs text-blue-800 dark:text-blue-300">
            {isHindi
              ? 'आपने Google से साइन अप किया है। यदि आप ईमेल और पासवर्ड से भी लॉगिन करना चाहते हैं तो यहाँ पासवर्ड सेट कर सकते हैं।'
              : 'You signed up with Google. You can set a password here if you also want to sign in with email and password.'}
          </p>
        )}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {user?.hasPassword && (
            <div className="md:col-span-2 md:max-w-md">
              <FormField
                label={isHindi ? 'वर्तमान पासवर्ड' : 'Current password'}
                type="password"
                autoComplete="current-password"
                error={passwordForm.formState.errors.currentPassword?.message}
                {...passwordForm.register('currentPassword', {
                  required: isHindi ? 'आवश्यक' : 'Required',
                })}
              />
            </div>
          )}

          <FormField
            label={isHindi ? 'नया पासवर्ड' : 'New password'}
            type="password"
            autoComplete="new-password"
            hint={isHindi ? 'कम से कम 8 अक्षर' : 'At least 8 characters'}
            error={passwordForm.formState.errors.newPassword?.message}
            {...passwordForm.register('newPassword', {
              required: isHindi ? 'आवश्यक' : 'Required',
              minLength: { value: 8, message: isHindi ? 'कम से कम 8 अक्षर' : 'At least 8 characters' },
              maxLength: { value: 72, message: isHindi ? 'अधिकतम 72 अक्षर' : 'Max 72 characters' },
            })}
          />

          <FormField
            label={isHindi ? 'नए पासवर्ड की पुष्टि करें' : 'Confirm new password'}
            type="password"
            autoComplete="new-password"
            error={passwordForm.formState.errors.confirmPassword?.message}
            {...passwordForm.register('confirmPassword', {
              required: isHindi ? 'आवश्यक' : 'Required',
              validate: (val) => val === newPwdValue || (isHindi ? 'पासवर्ड मेल नहीं खाते' : 'Passwords do not match'),
            })}
          />
        </div>

        <div className="mt-5 flex justify-end border-t border-slate-200 dark:border-slate-800 pt-4">
          <button type="submit" disabled={passwordMutation.isPending} className="btn-primary">
            {passwordMutation.isPending
              ? (isHindi ? 'अपडेट हो रहा है...' : 'Updating...')
              : user?.hasPassword
              ? (isHindi ? 'पासवर्ड अपडेट करें' : 'Update password')
              : (isHindi ? 'पासवर्ड सेट करें' : 'Set password')}
          </button>
        </div>
      </form>

      {/* N4: Session security / Logout everywhere */}
      <div className="card flex flex-wrap items-center justify-between gap-4 p-6">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {isHindi ? 'सक्रिय सत्र' : 'Active sessions'}
          </h3>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            {isHindi
              ? 'सभी ब्राउज़र और डिवाइस से VyaparFlow से तुरंत लॉग आउट करें।'
              : 'Sign out of VyaparFlow across all browsers and devices immediately.'}
          </p>
        </div>
        <button
          type="button"
          disabled={loggingOutAll}
          onClick={handleLogoutAll}
          className="btn-danger"
        >
          <LogOut className="h-4 w-4" />
          {loggingOutAll
            ? (isHindi ? 'लॉग आउट हो रहा है...' : 'Signing out...')
            : (isHindi ? 'हर जगह से लॉग आउट करें' : 'Log out everywhere')}
        </button>
      </div>
    </div>
  );
}
