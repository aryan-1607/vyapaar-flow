// Canonical period definitions shared by every analytics tool.
// All date boundaries are computed in the tenant's timezone inside PostgreSQL
// (weeks start on Monday, matching the dashboard).

const PERIOD_KEYS = [
  'today',
  'yesterday',
  'this_week',
  'last_week',
  'this_month',
  'last_month',
  'last_7_days',
  'previous_7_days',
  'last_30_days',
  'previous_30_days',
  'last_90_days',
  'this_year',
  'all_time',
];

const LABELS = {
  today: 'Today',
  yesterday: 'Yesterday',
  this_week: 'This week',
  last_week: 'Last week',
  this_month: 'This month',
  last_month: 'Last month',
  last_7_days: 'Last 7 days',
  previous_7_days: 'Previous 7 days',
  last_30_days: 'Last 30 days',
  previous_30_days: 'Previous 30 days',
  last_90_days: 'Last 90 days',
  this_year: 'This year',
  all_time: 'All time',
};

// Returns a SQL boolean predicate on orders alias `o` for the given period.
// `tzParam` is a placeholder such as "$2" that must be bound to the tenant timezone.
function periodPredicate(period, tzParam) {
  const local = `(o.created_at AT TIME ZONE ${tzParam})`;
  const nowLocal = `(now() AT TIME ZONE ${tzParam})`;
  const day = `date_trunc('day', ${nowLocal})`;
  const week = `date_trunc('week', ${nowLocal})`;
  const month = `date_trunc('month', ${nowLocal})`;
  const year = `date_trunc('year', ${nowLocal})`;

  switch (period) {
    case 'today':
      return `${local} >= ${day}`;
    case 'yesterday':
      return `${local} >= ${day} - interval '1 day' AND ${local} < ${day}`;
    case 'this_week':
      return `${local} >= ${week}`;
    case 'last_week':
      return `${local} >= ${week} - interval '7 days' AND ${local} < ${week}`;
    case 'this_month':
      return `${local} >= ${month}`;
    case 'last_month':
      return `${local} >= ${month} - interval '1 month' AND ${local} < ${month}`;
    case 'last_7_days':
      return `${local} >= ${day} - interval '6 days'`;
    case 'previous_7_days':
      return `${local} >= ${day} - interval '13 days' AND ${local} < ${day} - interval '6 days'`;
    case 'last_30_days':
      return `${local} >= ${day} - interval '29 days'`;
    case 'previous_30_days':
      return `${local} >= ${day} - interval '59 days' AND ${local} < ${day} - interval '29 days'`;
    case 'last_90_days':
      return `${local} >= ${day} - interval '89 days'`;
    case 'this_year':
      return `${local} >= ${year}`;
    case 'all_time':
      return 'TRUE';
    default:
      return null;
  }
}

function periodLabel(period) {
  return LABELS[period] || period;
}

// Lightweight text -> period mapping used by the offline deterministic planner.
function inferPeriod(text) {
  const q = String(text || '').toLowerCase();
  if (/\blast month\b|\bpichle\s+mahine\b|\bpichle\s+mahina\b|\bprevious\s+month\b/.test(q)) return 'last_month';
  if (/\blast week\b|\bpichle\s+haft[eay]\b|\bprevious\s+week\b/.test(q)) return 'last_week';
  if (/\byesterday\b/.test(q)) return 'yesterday';
  if (/\btoday\b|\baaj\b/.test(q)) return 'today';
  if (/\bthis\s+month\b|\bis\s+mahine\b|\bis\s+mahina\b|\bcurrent\s+month\b|\bmtd\b|\bthis month\b/.test(q)) return 'this_month';
  if (/\bthis week\b|\bis\s+haft[eay]\b|\bcurrent\s+week\b/.test(q)) return 'this_week';
  if (/\b(last|past)\s+7\s*(days?|din)\b|\b7\s*(days?|din)\b/.test(q)) return 'last_7_days';
  if (/\b(last|past)\s+30\s*(days?|din)\b|\b30\s*(days?|din)\b/.test(q)) return 'last_30_days';
  if (/\b(last|past)\s+90\s*(days?|din)\b|\b90\s*(days?|din)\b|\bquarter\b/.test(q)) return 'last_90_days';
  if (/\bthis\s+year\b|\byear\b/.test(q)) return 'this_year';
  if (/\ball[\s-]?time\b|\bever\b|\btotal\b/.test(q)) return 'all_time';
  if (/\bthis month\b|\bmonth\b/.test(q)) return 'this_month';
  if (/\bweek\b/.test(q)) return 'last_7_days';
  return 'this_month';
}

module.exports = { PERIOD_KEYS, LABELS, periodPredicate, periodLabel, inferPeriod };
