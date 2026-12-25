const ERROR_MESSAGES = {
  UNAUTHORIZED: 'Your session has expired. Please log in again.',
  INVALID_CREDENTIALS: 'Invalid email or password.',
  EMAIL_NOT_REGISTERED: 'This email is not registered yet. Please create an account first.',
  WRONG_CURRENT_PASSWORD: 'Your current password is incorrect.',
  USER_INACTIVE: 'Your account is deactivated. Please contact your admin.',
  TENANT_INACTIVE: 'This company account is suspended.',
  FORBIDDEN: 'You do not have permission to perform this action.',
  EMAIL_TAKEN: 'This email is already registered.',
  EMAIL_NOT_VERIFIED: 'Please verify your email address first.',
  EMAIL_NOT_CONFIGURED: 'Email service is not configured yet. Please try again later.',
  EMAIL_DELIVERY_FAILED: 'Unable to send email right now. Please try again later.',
  INVALID_RESET_TOKEN: 'This password reset link is invalid or has expired.',
  INVALID_INVITE: 'This invitation link is invalid, already used, or has expired.',
  NOT_FOUND: 'Record not found.',
  PRODUCT_NOT_FOUND: 'Product not found.',
  CUSTOMER_NOT_FOUND: 'Customer not found.',
  NETWORK_ERROR: 'Unable to connect to server.',
  RATE_LIMITED: 'Too many attempts. Please wait a moment and try again.',
  AI_DISABLED: 'AI Assistant is temporarily turned off by your administrator. The built-in assistant is still available.',
  AI_ERROR: 'The assistant could not answer right now. Please try again.',
  AI_TIMEOUT: 'The assistant took too long to respond. Please try again.',
  AI_RATE_LIMITED: "You're sending messages too quickly. Please wait a moment and try again.",
};

const PASS_THROUGH_CODES = new Set([
  'INSUFFICIENT_STOCK',
  'PRODUCT_ARCHIVED',
  'INVALID_TRANSITION',
  'CONFLICT',
  'VALIDATION_ERROR',
  'OTP_INVALIDATED',
  'AI_QUOTA_EXCEEDED',
]);

export function getErrorMessage(err) {
  if (!err) return 'Something went wrong';
  const code = err.code;
  if (code === 'RATE_LIMITED') {
    if (err.retryAfterSeconds) {
      return `Too many attempts. Please try again in ${err.retryAfterSeconds} seconds.`;
    }
    return err.message || ERROR_MESSAGES.RATE_LIMITED;
  }
  if (code === 'AI_RATE_LIMITED') {
    if (err.retryAfterSeconds) {
      return `You're sending messages too quickly. Please wait ${err.retryAfterSeconds} seconds and try again.`;
    }
    return err.message || ERROR_MESSAGES.AI_RATE_LIMITED;
  }
  if (code && PASS_THROUGH_CODES.has(code)) {
    return err.message || 'Something went wrong';
  }
  if (code && ERROR_MESSAGES[code]) {
    return ERROR_MESSAGES[code];
  }
  return err.message || 'Something went wrong';
}
