import axios from 'axios';

// F8: Access token kept strictly in memory (reduces XSS exposure vs localStorage).
// Refresh token lives in an httpOnly cookie managed by the backend.
let accessToken = null;
let sessionVersion = 0;

export const getToken = () => accessToken;
export const getSessionVersion = () => sessionVersion;

export const setToken = (token) => {
  accessToken = token || null;
  sessionVersion += 1;
};

export const clearToken = () => {
  accessToken = null;
  sessionVersion += 1;
};

let unauthorizedHandler = null;
export const setUnauthorizedHandler = (fn) => {
  unauthorizedHandler = fn;
};

export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api/v1',
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  const token = getToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Single-flight silent refresh promise so concurrent 401s and React StrictMode
// double-mounts share ONE rotation request and never revoke each other's cookie.
let refreshPromise = null;

export async function silentRefresh() {
  if (!refreshPromise) {
    const startVersion = sessionVersion;
    refreshPromise = apiClient
      .post('/auth/refresh', null, { _skipAuthRefresh: true })
      .then((res) => {
        const nextToken = res.data?.data?.token;
        if (!nextToken) throw new Error('No token returned');
        // Do not overwrite a newer session established while refresh was in flight
        if (sessionVersion === startVersion) {
          setToken(nextToken);
          return nextToken;
        }
        return getToken() || nextToken;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (!error.response) {
      const netErr = new Error('Unable to connect to server');
      netErr.status = 0;
      netErr.code = 'NETWORK_ERROR';
      return Promise.reject(netErr);
    }

    const { status, data } = error.response;
    const errPayload = data?.error || {};
    const code = errPayload.code || 'ERROR';
    const message = errPayload.message || 'Something went wrong';
    const retryAfterSeconds = errPayload.retryAfterSeconds;

    const config = error.config || {};
    const url = config.url || '';
    const isAuthPublic =
      url.includes('/auth/login') ||
      url.includes('/auth/signup') ||
      url.includes('/auth/refresh') ||
      url.includes('/auth/logout') ||
      url.includes('/auth/forgot-password') ||
      url.includes('/auth/reset-password') ||
      url.includes('/auth/oauth/dev');

    // F2: ONLY treat explicit UNAUTHORIZED (invalid/expired token) as session expiry.
    // Never log out on WRONG_CURRENT_PASSWORD or INVALID_CREDENTIALS.
    if (status === 401 && code === 'UNAUTHORIZED' && !isAuthPublic && !config._skipAuthRefresh) {
      const failedToken = config.headers?.Authorization?.replace(/^Bearer\s+/i, '') || null;
      const currentToken = getToken();

      // If another request already established a newer token, retry with it immediately
      if (currentToken && failedToken && currentToken !== failedToken && !config._retried) {
        config._retried = true;
        config.headers = config.headers || {};
        config.headers.Authorization = `Bearer ${currentToken}`;
        return apiClient(config);
      }

      if (!config._retried) {
        config._retried = true;
        try {
          const newToken = await silentRefresh();
          config.headers = config.headers || {};
          config.headers.Authorization = `Bearer ${newToken}`;
          return apiClient(config);
        } catch {
          // Only expire if no newer session has been established in the meantime
          if (!getToken() || getToken() === failedToken) {
            clearToken();
            if (unauthorizedHandler) unauthorizedHandler({ expired: true });
          }
        }
      } else if (!getToken() || getToken() === failedToken) {
        clearToken();
        if (unauthorizedHandler) unauthorizedHandler({ expired: true });
      }
    }

    const normalized = new Error(message);
    normalized.status = status;
    normalized.code = code;
    if (retryAfterSeconds) normalized.retryAfterSeconds = retryAfterSeconds;
    return Promise.reject(normalized);
  }
);

export const unwrap = (promise) => promise.then((res) => res.data.data);
