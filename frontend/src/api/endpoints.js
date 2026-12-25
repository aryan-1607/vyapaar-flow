import { apiClient, unwrap } from './client';

// Clean query params (empty strings / undefined hatao taaki Joi fail na ho)
function cleanParams(params = {}) {
  const out = {};
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') {
      out[k] = v;
    }
  }
  return out;
}

export const authApi = {
  signup: (body) => unwrap(apiClient.post('/auth/signup', body)),
  login: (body) => unwrap(apiClient.post('/auth/login', body)),
  refresh: () => unwrap(apiClient.post('/auth/refresh', null, { _skipAuthRefresh: true })),
  logout: () => unwrap(apiClient.post('/auth/logout', null, { _skipAuthRefresh: true })),
  logoutAll: () => unwrap(apiClient.post('/auth/logout-all')),
  forgotPassword: (body) => unwrap(apiClient.post('/auth/forgot-password', body)),
  resetPassword: (body) => unwrap(apiClient.post('/auth/reset-password', body)),
  oauthProviders: () => unwrap(apiClient.get('/auth/oauth/providers')),
  testAccounts: () => unwrap(apiClient.get('/auth/test-accounts')),
  devOAuth: (body) => unwrap(apiClient.post('/auth/oauth/dev', body)),
  me: () => unwrap(apiClient.get('/auth/me')),
  updateProfile: (body) => unwrap(apiClient.patch('/auth/profile', body)),
  changePassword: (body) => unwrap(apiClient.patch('/auth/password', body)),
  sendOtp: (body) => unwrap(apiClient.post('/auth/otp/send', body)),
  verifyOtp: (body) => unwrap(apiClient.post('/auth/otp/verify', body)),
  saveOnboardingOrganization: (body) => unwrap(apiClient.patch('/auth/onboarding/organization', body)),
  saveOnboardingInventory: (body) => unwrap(apiClient.patch('/auth/onboarding/inventory', body)),
};

export const productsApi = {
  list: (params) => unwrap(apiClient.get('/products', { params: cleanParams(params) })),
  get: (id) => unwrap(apiClient.get(`/products/${id}`)),
  create: (body) => unwrap(apiClient.post('/products', body)),
  update: (id, body) => unwrap(apiClient.patch(`/products/${id}`, body)),
  archive: (id) => unwrap(apiClient.delete(`/products/${id}`)),
};

export const customersApi = {
  list: (params) => unwrap(apiClient.get('/customers', { params: cleanParams(params) })),
  get: (id) => unwrap(apiClient.get(`/customers/${id}`)),
  create: (body) => unwrap(apiClient.post('/customers', body)),
  update: (id, body) => unwrap(apiClient.patch(`/customers/${id}`, body)),
  remove: (id) => unwrap(apiClient.delete(`/customers/${id}`)),
};

export const inventoryApi = {
  adjust: (body) => unwrap(apiClient.post('/inventory/adjust', body)),
  movements: (params) => unwrap(apiClient.get('/inventory/movements', { params: cleanParams(params) })),
  lowStock: () => unwrap(apiClient.get('/inventory/low-stock')),
  summary: () => unwrap(apiClient.get('/inventory/summary')),
};

export const ordersApi = {
  list: (params) => unwrap(apiClient.get('/orders', { params: cleanParams(params) })),
  get: (id) => unwrap(apiClient.get(`/orders/${id}`)),
  invoice: (id) => unwrap(apiClient.get(`/orders/${id}/invoice`)),
  create: (body) => unwrap(apiClient.post('/orders', body)),
  setStatus: (id, status) => unwrap(apiClient.patch(`/orders/${id}/status`, { status })),
};

export const usersApi = {
  list: () => unwrap(apiClient.get('/users')),
  create: (body) => unwrap(apiClient.post('/users', body)),
  updateRole: (id, role) => unwrap(apiClient.patch(`/users/${id}/role`, { role })),
  updateStatus: (id, isActive) => unwrap(apiClient.patch(`/users/${id}/status`, { isActive })),
  remove: (id) => unwrap(apiClient.delete(`/users/${id}`)),
  listInvites: () => unwrap(apiClient.get('/users/invites')),
  createInvite: (body) => unwrap(apiClient.post('/users/invites', body)),
  resendInvite: (inviteId) => unwrap(apiClient.post(`/users/invites/${inviteId}/resend`)),
  revokeInvite: (inviteId) => unwrap(apiClient.delete(`/users/invites/${inviteId}`)),
  verifyInvite: (token) => unwrap(apiClient.get('/users/invites/verify', { params: { token } })),
  acceptInvite: (body) => unwrap(apiClient.post('/users/invites/accept', body)),
};

export const dashboardApi = {
  summary: () => unwrap(apiClient.get('/dashboard/summary')),
};

export const aiApi = {
  products: (search = '') => unwrap(apiClient.get('/ai/products', { params: cleanParams({ search }) })),
  forecast: (productId, horizon = 14) =>
    unwrap(apiClient.get('/ai/forecast', { params: { productId, horizon } })),
  reorderSuggestions: () => unwrap(apiClient.get('/ai/reorder-suggestions')),
  anomalies: () => unwrap(apiClient.get('/ai/anomalies')),
  digest: () => unwrap(apiClient.get('/ai/digest')),
  why: (params) => unwrap(apiClient.get('/ai/why', { params: cleanParams(params) })),
  usage: () => unwrap(apiClient.get('/ai/usage')),
  documents: () => unwrap(apiClient.get('/ai/documents')),
  document: (id) => unwrap(apiClient.get(`/ai/documents/${id}`)),
  extractDocument: (body) => unwrap(apiClient.post('/ai/documents/extract', body)),
  confirmDocument: (id, body) => unwrap(apiClient.post(`/ai/documents/${id}/confirm`, body)),
  discardDocument: (id, body = {}) => unwrap(apiClient.post(`/ai/documents/${id}/discard`, body)),
  conversations: (search = '') => unwrap(apiClient.get('/ai/conversations', { params: cleanParams({ search }) })),
  conversation: (id) => unwrap(apiClient.get(`/ai/conversations/${id}`)),
  renameConversation: (id, title) => unwrap(apiClient.patch(`/ai/conversations/${id}`, { title })),
  deleteConversation: (id) => unwrap(apiClient.delete(`/ai/conversations/${id}`)),
  feedback: (messageId, body) => unwrap(apiClient.post(`/ai/messages/${messageId}/feedback`, body)),
  chat: (body) => unwrap(apiClient.post('/ai/chat', body)),
};
