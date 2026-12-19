// Shared validation constants (F9, F10)

const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD'];

const LANGUAGES = ['English (India)', 'English (US)', 'English (UK)', 'Hindi'];

const TIMEZONES = [
  'Asia/Kolkata',
  'America/New_York',
  'America/Los_Angeles',
  'America/Chicago',
  'Europe/London',
  'Europe/Berlin',
  'Europe/Paris',
  'Asia/Dubai',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
  'UTC',
];

const FISCAL_YEARS = [
  'April - March',
  'January - December',
  'July - June',
  'October - September',
];

const VALUATION_METHODS = ['FIFO', 'Weighted Average', 'LIFO'];

// F9: Validate real IANA timezone using Intl (allows valid zones beyond the dropdown list too)
function isValidTimezone(tz) {
  if (!tz || typeof tz !== 'string') return false;
  if (TIMEZONES.includes(tz)) return true;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

// F10: Safe numeric caps so orders never hit PostgreSQL NUMERIC(12,2) overflow (max 9,999,999,999.99)
const MAX_UNIT_PRICE = 9999999.99; // < 1 crore
const MAX_DISCOUNT = 9999999.99;
const MAX_ORDER_TOTAL_PAISE = 99999999999; // ~99.99 crore paise = 999,999,999.99 (< NUMERIC(12,2))

module.exports = {
  CURRENCIES,
  LANGUAGES,
  TIMEZONES,
  FISCAL_YEARS,
  VALUATION_METHODS,
  isValidTimezone,
  MAX_UNIT_PRICE,
  MAX_DISCOUNT,
  MAX_ORDER_TOTAL_PAISE,
};
