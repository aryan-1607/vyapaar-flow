const Joi = require('joi');
const {
  CURRENCIES,
  LANGUAGES,
  FISCAL_YEARS,
  VALUATION_METHODS,
  isValidTimezone,
} = require('../../utils/constants');

const password = Joi.string().min(8).max(72).required();

// F11: Only allow safe URL schemes (https/http), our own avatar proxy path, or bounded base64 image data URI
const safeAvatarUrl = Joi.string()
  .trim()
  .allow('', null)
  .max(2000000)
  .custom((value, helpers) => {
    if (!value) return value;
    if (value.startsWith('/api/v1/auth/avatar/')) return value;
    if (/^https?:\/\//i.test(value)) {
      if (value.length > 2048) return helpers.error('string.max');
      return value;
    }
    const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i.exec(value);
    if (!match) return helpers.error('any.invalid');
    const approxBytes = Math.ceil((match[2].length * 3) / 4);
    if (approxBytes > 1500000) return helpers.error('any.invalid');
    return value;
  }, 'safe avatar URL')
  .messages({
    'any.invalid': 'Avatar must be a PNG, JPG, or WebP image (max 1.5 MB) or a valid http/https URL',
  });

// F9: Strict YYYY-MM-DD validation with sensible date range
const isoDateOnly = Joi.string()
  .trim()
  .allow('', null)
  .custom((value, helpers) => {
    if (!value) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return helpers.error('any.invalid');
    const d = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) {
      return helpers.error('any.invalid');
    }
    const year = d.getUTCFullYear();
    const maxYear = new Date().getUTCFullYear() + 2;
    if (year < 1990 || year > maxYear) return helpers.error('any.invalid');
    return value;
  }, 'YYYY-MM-DD date')
  .messages({ 'any.invalid': 'Inventory start date must be a valid YYYY-MM-DD date between 1990 and two years from now' });

const timezoneField = Joi.string()
  .trim()
  .required()
  .custom((value, helpers) => {
    if (!isValidTimezone(value)) return helpers.error('any.invalid');
    return value;
  }, 'IANA timezone')
  .messages({ 'any.invalid': 'Please select a valid IANA timezone' });

exports.signup = Joi.object({
  companyName: Joi.string().trim().min(2).max(100).allow('', null),
  ownerName: Joi.string().trim().min(2).max(100).required(),
  email: Joi.string().trim().lowercase().email().required(),
  phone: Joi.string().trim().pattern(/^\+?[0-9\s-]{7,20}$/).allow('', null),
  password,
});

exports.login = Joi.object({
  email: Joi.string().trim().lowercase().email().required(),
  password: Joi.string().required(),
});

exports.forgotPassword = Joi.object({
  email: Joi.string().trim().lowercase().email().required(),
});

exports.resetPassword = Joi.object({
  token: Joi.string().trim().min(16).max(200).required(),
  newPassword: password,
});

exports.devOAuth = Joi.object({
  provider: Joi.string().valid('google').required(),
  email: Joi.string().trim().lowercase().email().required(),
  name: Joi.string().trim().min(2).max(100).required(),
  companyName: Joi.string().trim().min(2).max(100).allow('', null),
});

exports.updateProfile = Joi.object({
  name: Joi.string().trim().min(2).max(100),
  email: Joi.string().trim().lowercase().email(),
  phone: Joi.string().trim().allow('', null).max(30),
  jobTitle: Joi.string().trim().allow('', null).max(100),
  bio: Joi.string().trim().allow('', null).max(500),
  avatarUrl: safeAvatarUrl,
  companyName: Joi.string().trim().min(2).max(100),
  theme: Joi.string().valid('light', 'dark'),
}).min(1);

exports.changePassword = Joi.object({
  currentPassword: Joi.string().allow('', null),
  newPassword: password,
});

exports.sendOtp = Joi.object({
  email: Joi.string().trim().lowercase().email().allow('', null),
});

exports.verifyOtp = Joi.object({
  otp: Joi.string().trim().pattern(/^\d{8}$/).required(),
});

exports.onboardingOrganization = Joi.object({
  organizationName: Joi.string().trim().min(2).max(100).required(),
  legalName: Joi.string().trim().allow('', null).max(150),
  industry: Joi.string().trim().min(1).max(100).required(),
  businessSize: Joi.string().trim().allow('', null).max(50),
  country: Joi.string().trim().min(1).max(100).required(),
  state: Joi.string().trim().allow('', null).max(100),
  city: Joi.string().trim().allow('', null).max(100),
  addressLine1: Joi.string().trim().allow('', null).max(200),
  addressLine2: Joi.string().trim().allow('', null).max(200),
  postalCode: Joi.string().trim().allow('', null).max(20),
  taxId: Joi.string().trim().allow('', null).max(50),
  website: Joi.string().trim().allow('', null).max(200),
  currency: Joi.string().trim().valid(...CURRENCIES).required(),
  language: Joi.string().trim().valid(...LANGUAGES).required(),
  timezone: timezoneField,
  inventoryStartDate: isoDateOnly,
  fiscalYear: Joi.string().trim().valid(...FISCAL_YEARS).required(),
  valuationMethod: Joi.string().trim().valid(...VALUATION_METHODS).default('FIFO'),
});

exports.onboardingInventory = Joi.object({
  inventoryType: Joi.string().trim().allow('', null).max(100),
  inventoryCapabilities: Joi.array().items(Joi.string().trim().max(100)).default([]),
  skuScale: Joi.string().trim().allow('', null).max(50),
  salesChannels: Joi.array().items(Joi.string().trim().max(50)).default([]),
  skip: Joi.boolean().default(false),
});
