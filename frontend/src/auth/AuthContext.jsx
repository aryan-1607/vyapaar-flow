import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { authApi } from '../api/endpoints';
import {
  clearToken,
  getToken,
  setToken,
  setUnauthorizedHandler,
  silentRefresh,
} from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  // Monotonic epoch prevents any stale background refresh from wiping/overwriting a newer login/signup/OAuth session
  const authEpochRef = useRef(0);

  const clearLocalSession = useCallback(
    ({ expired = false } = {}) => {
      authEpochRef.current += 1;
      clearToken();
      setUser(null);
      queryClient.clear();
      if (expired) {
        toast.error('Your session expired. Please log in again.', { id: 'session-expired' });
      }
    },
    [queryClient]
  );

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } catch {
      // Ignore network errors during logout
    }
    clearLocalSession({ expired: false });
  }, [clearLocalSession]);

  const logoutAll = useCallback(async () => {
    await authApi.logoutAll();
    clearLocalSession({ expired: false });
  }, [clearLocalSession]);

  useEffect(() => {
    setUnauthorizedHandler(clearLocalSession);
    return () => setUnauthorizedHandler(null);
  }, [clearLocalSession]);

  // F8: Silent session restore via httpOnly refresh cookie on initial page load.
  // Skips /oauth/callback (which already receives a fresh #token=...) and shares
  // a single-flight refresh promise so React StrictMode never double-rotates the cookie.
  useEffect(() => {
    let cancelled = false;
    const myEpoch = authEpochRef.current;

    if (window.location.pathname === '/oauth/callback' || getToken()) {
      setLoading(false);
      return undefined;
    }

    silentRefresh()
      .then(() => {
        if (cancelled || authEpochRef.current !== myEpoch) return null;
        return authApi.me();
      })
      .then((me) => {
        if (!cancelled && authEpochRef.current === myEpoch && me) {
          setUser(me);
        }
      })
      .catch(() => {
        // NEVER clear token/user if a newer login/signup/OAuth session already started
        if (!cancelled && authEpochRef.current === myEpoch && !getToken()) {
          setUser(null);
        }
      })
      .finally(() => {
        if (!cancelled && authEpochRef.current === myEpoch) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Honor the theme the person picked on the login/auth screen when their
  // session starts, and persist it to their profile so it stays consistent.
  const syncLoginTheme = useCallback(async (me) => {
    let loginTheme = 'dark';
    try {
      loginTheme = window.localStorage.getItem('vf_theme') === 'light' ? 'light' : 'dark';
    } catch {
      // Ignore storage errors and fall back to dark
    }
    if (!me || me.theme === loginTheme) return me;
    try {
      const updated = await authApi.updateProfile({ theme: loginTheme });
      return { ...me, ...updated, theme: loginTheme };
    } catch {
      // Never block sign-in if saving the theme fails; continue in chosen mode
      return { ...me, theme: loginTheme };
    }
  }, []);

  const establishSession = useCallback(async (token) => {
    authEpochRef.current += 1;
    const myEpoch = authEpochRef.current;
    setToken(token);
    try {
      const me = await authApi.me();
      const syncedUser = await syncLoginTheme(me);
      if (authEpochRef.current === myEpoch) {
        setUser(syncedUser);
        setLoading(false);
      }
      return syncedUser;
    } catch (err) {
      if (authEpochRef.current === myEpoch) {
        clearToken();
        setUser(null);
        setLoading(false);
      }
      throw err;
    }
  }, [syncLoginTheme]);

  const login = useCallback(
    async (credentials) => {
      const res = await authApi.login(credentials);
      return establishSession(res.token);
    },
    [establishSession]
  );

  const signup = useCallback(
    async (payload) => {
      const res = await authApi.signup(payload);
      return establishSession(res.token);
    },
    [establishSession]
  );

  const loginWithToken = useCallback(
    async (token) => establishSession(token),
    [establishSession]
  );

  const devOAuthLogin = useCallback(
    async (payload) => {
      const res = await authApi.devOAuth(payload);
      return establishSession(res.token);
    },
    [establishSession]
  );

  const refreshUser = useCallback(async () => {
    const me = await authApi.me();
    setUser(me);
    return me;
  }, []);

  const value = {
    user,
    setUser,
    loading,
    isAuthenticated: Boolean(user),
    login,
    signup,
    loginWithToken,
    devOAuthLogin,
    refreshUser,
    logout,
    logoutAll,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
