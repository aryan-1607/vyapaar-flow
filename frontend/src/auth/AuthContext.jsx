import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { authApi } from '../api/endpoints';
import { clearToken, setToken, setUnauthorizedHandler } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const clearLocalSession = useCallback(
    ({ expired = false } = {}) => {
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

  // F8: Silent session restore via httpOnly refresh cookie on page load
  useEffect(() => {
    let cancelled = false;

    authApi
      .refresh()
      .then((res) => {
        if (cancelled) return null;
        if (!res?.token) throw new Error('No token');
        setToken(res.token);
        return authApi.me();
      })
      .then((me) => {
        if (!cancelled && me) setUser(me);
      })
      .catch(() => {
        if (!cancelled) {
          clearToken();
          setUser(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (credentials) => {
    const res = await authApi.login(credentials);
    setToken(res.token);
    const me = await authApi.me();
    setUser(me);
    return me;
  }, []);

  const signup = useCallback(async (payload) => {
    const res = await authApi.signup(payload);
    setToken(res.token);
    const me = await authApi.me();
    setUser(me);
    return me;
  }, []);

  const loginWithToken = useCallback(async (token) => {
    setToken(token);
    const me = await authApi.me();
    setUser(me);
    return me;
  }, []);

  const devOAuthLogin = useCallback(async (payload) => {
    const res = await authApi.devOAuth(payload);
    setToken(res.token);
    const me = await authApi.me();
    setUser(me);
    return me;
  }, []);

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
