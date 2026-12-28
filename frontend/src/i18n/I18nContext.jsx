import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { translations } from './translations';

const LANG_STORAGE_KEY = 'vf_lang';

const I18nContext = createContext({
  lang: 'en',
  isHindi: false,
  setLang: () => {},
  toggleLang: () => {},
  t: (key) => key,
});

function interpolate(str, params) {
  if (!params || typeof str !== 'string') return str;
  return str.replace(/\{(\w+)\}/g, (match, k) =>
    params[k] !== undefined && params[k] !== null ? String(params[k]) : match
  );
}

export function I18nProvider({ children }) {
  const [lang, setLangState] = useState(() => {
    if (typeof window === 'undefined') return 'en';
    try {
      const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
      return saved === 'hi' ? 'hi' : 'en';
    } catch {
      return 'en';
    }
  });

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang === 'hi' ? 'hi' : 'en';
    }
  }, [lang]);

  const setLang = useCallback((nextLang) => {
    const normalized = nextLang === 'hi' ? 'hi' : 'en';
    setLangState(normalized);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, normalized);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLang(lang === 'hi' ? 'en' : 'hi');
  }, [lang, setLang]);

  const t = useCallback(
    (key, params) => {
      const dict = translations[lang] || translations.en;
      const val = dict[key] ?? translations.en[key] ?? key;
      return interpolate(val, params);
    },
    [lang]
  );

  return (
    <I18nContext.Provider
      value={{
        lang,
        isHindi: lang === 'hi',
        setLang,
        toggleLang,
        t,
      }}
    >
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  return useContext(I18nContext);
}
