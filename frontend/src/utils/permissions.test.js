import { describe, it, expect } from 'vitest';
import { can, PERMISSIONS } from './permissions';

describe('permissions matrix', () => {
  it('grants owner and admin team management, restricts others', () => {
    expect(can('owner', 'team:manage')).toBe(true);
    expect(can('admin', 'team:manage')).toBe(true);
    expect(can('manager', 'team:manage')).toBe(false);
    expect(can('staff', 'team:manage')).toBe(false);
    expect(can('viewer', 'team:manage')).toBe(false);
  });

  it('allows staff to create orders and write customers, but not adjust stock or write products', () => {
    expect(can('staff', 'order:create')).toBe(true);
    expect(can('staff', 'customer:write')).toBe(true);
    expect(can('staff', 'stock:adjust')).toBe(false);
    expect(can('staff', 'product:write')).toBe(false);
    expect(can('staff', 'order:status')).toBe(false);
  });

  it('gives viewer no write permissions', () => {
    for (const action of Object.keys(PERMISSIONS)) {
      expect(can('viewer', action)).toBe(false);
    }
  });

  it('restricts ai:view to owner, admin, and manager', () => {
    expect(can('owner', 'ai:view')).toBe(true);
    expect(can('admin', 'ai:view')).toBe(true);
    expect(can('manager', 'ai:view')).toBe(true);
    expect(can('staff', 'ai:view')).toBe(false);
    expect(can('viewer', 'ai:view')).toBe(false);
  });
});
