import { describe, it, expect } from 'vitest';
import { getErrorMessage } from './errors';

describe('getErrorMessage', () => {
  it('maps known error codes to friendly messages', () => {
    expect(getErrorMessage({ code: 'INVALID_CREDENTIALS', message: 'raw' })).toBe('Invalid email or password.');
    expect(getErrorMessage({ code: 'EMAIL_TAKEN', message: 'raw' })).toBe('This email is already registered.');
    expect(getErrorMessage({ code: 'NETWORK_ERROR', message: 'raw' })).toBe('Unable to connect to server.');
  });

  it('passes through backend message for domain-specific codes', () => {
    expect(getErrorMessage({ code: 'INSUFFICIENT_STOCK', message: 'Insufficient stock for "Pen" (available: 2)' })).toBe(
      'Insufficient stock for "Pen" (available: 2)'
    );
    expect(getErrorMessage({ code: 'INVALID_TRANSITION', message: 'Cannot change order from DELIVERED to CANCELLED' })).toBe(
      'Cannot change order from DELIVERED to CANCELLED'
    );
  });

  it('falls back cleanly for unknown or empty errors', () => {
    expect(getErrorMessage({ code: 'UNKNOWN_X', message: 'Custom backend error' })).toBe('Custom backend error');
    expect(getErrorMessage(null)).toBe('Something went wrong');
  });

  it('maps WRONG_CURRENT_PASSWORD and RATE_LIMITED cleanly', () => {
    expect(getErrorMessage({ code: 'WRONG_CURRENT_PASSWORD', message: 'raw' })).toBe(
      'Your current password is incorrect.'
    );
    expect(getErrorMessage({ code: 'RATE_LIMITED', retryAfterSeconds: 45 })).toBe(
      'Too many attempts. Please try again in 45 seconds.'
    );
  });
});
