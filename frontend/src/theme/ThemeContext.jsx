import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { authApi } from '../api/endpoints';
import { useAuth } from '../auth/AuthContext';

const THEME_STORAGE_KEY = 'vf_theme';

const ThemeContext = createContext({
  theme: 'dark',
  isDark: true,
  savingTheme: false,
  setTheme: async () => {},
});

function applyThemeToDom(theme) {
  if (typeof document === 'undefined') return;
  const isDark = theme === 'dark';
  document.documentElement.classList.toggle('dark', isDark);
}

export function ThemeProvider({ children }) {
  const { user, setUser, loading } = useAuth();
  const [theme, setThemeState] = useState(() => {
    if (typeof window === 'undefined') return 'dark';
    return window.localStorage.getItem(THEME_STORAGE_KEY) === 'light' ? 'light' : 'dark';
  });
  const [savingTheme, setSavingTheme] = useState(false);

  // Sync theme with authenticated user; default to dark mode unless light is explicitly saved
  useEffect(() => {
    if (loading) return;
    if (!user) {
      let saved = null;
      try {
        saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
      const next = saved === 'light' ? 'light' : 'dark';
      setThemeState(next);
      applyThemeToDom(next);
      return;
    }

    const userTheme = user.theme === 'light' ? 'light' : 'dark';
    setThemeState(userTheme);
    applyThemeToDom(userTheme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, userTheme);
    } catch {
      // Ignore storage errors
    }
  }, [user, loading]);

  // Apply DOM class whenever theme state changes
  useEffect(() => {
    applyThemeToDom(theme);
  }, [theme]);

  const setTheme = useCallback(
    async (nextTheme) => {
      const normalized = nextTheme === 'dark' ? 'dark' : 'light';
      const prevTheme = theme;
      if (normalized === prevTheme && user?.theme === normalized) return;

      setThemeState(normalized);
      applyThemeToDom(normalized);
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, normalized);
      } catch {
        // Ignore storage errors
      }

      if (!user) return;

      setSavingTheme(true);
      try {
        const updated = await authApi.updateProfile({ theme: normalized });
        setUser(updated);
      } catch (err) {
        setThemeState(prevTheme);
        applyThemeToDom(prevTheme);
        try {
          window.localStorage.setItem(THEME_STORAGE_KEY, prevTheme);
        } catch {
          // Ignore storage errors
        }
        throw err;
      } finally {
        setSavingTheme(false);
      }
    },
    [theme, user, setUser]
  );

  return (
    <ThemeContext.Provider
      value={{
        theme,
        isDark: theme === 'dark',
        savingTheme,
        setTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
