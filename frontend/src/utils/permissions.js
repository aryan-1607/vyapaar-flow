export const PERMISSIONS = {
  'product:write': ['owner', 'admin', 'manager'],
  'customer:write': ['owner', 'admin', 'manager', 'staff'],
  'customer:delete': ['owner', 'admin', 'manager'],
  'stock:adjust': ['owner', 'admin', 'manager'],
  'order:create': ['owner', 'admin', 'manager', 'staff'],
  'order:status': ['owner', 'admin', 'manager'],
  'team:manage': ['owner', 'admin'],
  'ai:view': ['owner', 'admin', 'manager'],
};

export function can(role, action) {
  if (!role || !action) return false;
  const allowed = PERMISSIONS[action];
  return Array.isArray(allowed) && allowed.includes(role);
}
