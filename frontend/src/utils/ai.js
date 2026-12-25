// Small presentation helpers for the AI assistant UI.

export const FALLBACK_REASON_LABELS = {
  kill_switch: 'AI is turned off by your administrator — using the built-in assistant.',
  provider_not_configured: 'AI provider is not configured — using the built-in assistant.',
  not_configured: 'AI provider is not configured — using the built-in assistant.',
  unknown_provider: 'AI provider is not recognised — using the built-in assistant.',
  budget_exceeded: 'Monthly AI budget reached — using the built-in assistant.',
  provider_error: 'AI provider is unavailable — using the built-in assistant.',
  timeout: 'AI took too long to respond — using the built-in assistant.',
  empty_answer: 'AI returned an empty answer — using the built-in assistant.',
};

export function fallbackReasonLabel(reason) {
  return FALLBACK_REASON_LABELS[reason] || 'Using the built-in assistant.';
}

const PROMPTS = {
  en: {
    base: [
      'Give me my sales summary this month',
      'Which products are low on stock?',
      'What should I reorder this week?',
      'Who are my top customers this month?',
      'Show my pending orders',
      'How do I create an order?',
    ],
    owner: ['What is my gross profit this month?', 'Who owes me money?'],
    manager: ['Show me stock status', 'Show dead stock for 60 days'],
  },
  hinglish: {
    base: [
      'Is mahine ki sale summary batao',
      'Kaun se products ka stock khatam ho raha hai?',
      'Kya mangwana chahiye stock mein?',
      'Sabse zyada khareedne wala customer kaun hai?',
      'Kitne orders pending hain?',
      'Order kaise banaye?',
    ],
    owner: ['Is mahine ka munafa kitna hai?', 'Kitna udhaar baaki hai?'],
    manager: ['Mera stock kitne ka hai?', 'Kaun se products 30 din se nahi bike?'],
  },
};

// Role-aware starter prompts. Owners/admins see profit + receivables first;
// managers see stock/operations prompts first. All roles can ask everything.
export function buildSuggestedPrompts(role, lang = 'en') {
  const set = PROMPTS[lang] || PROMPTS.en;
  const isOwnerLike = role === 'owner' || role === 'admin';
  const roleSpecific = isOwnerLike ? set.owner : set.manager;
  return [...roleSpecific, ...set.base].slice(0, 8);
}

export function formatChartValue(value, money = false, currency = 'INR') {
  const n = Number(value || 0);
  if (!money) return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(n);
  try {
    return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(n);
  } catch {
    return `${currency} ${Math.round(n)}`;
  }
}
