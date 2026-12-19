// Currency-aware amount in words helper for invoices (N1)

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigits(n) {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`;
}

function threeDigits(n) {
  if (n < 100) return twoDigits(n);
  return `${ONES[Math.floor(n / 100)]} Hundred${n % 100 ? ` ${twoDigits(n % 100)}` : ''}`;
}

function integerToWordsIndian(num) {
  if (num === 0) return 'Zero';
  const parts = [];
  const crore = Math.floor(num / 10000000);
  num %= 10000000;
  const lakh = Math.floor(num / 100000);
  num %= 100000;
  const thousand = Math.floor(num / 1000);
  num %= 1000;
  if (crore) parts.push(`${integerToWordsIndian(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (num) parts.push(threeDigits(num));
  return parts.join(' ');
}

function integerToWordsWestern(num) {
  if (num === 0) return 'Zero';
  const parts = [];
  const billion = Math.floor(num / 1000000000);
  num %= 1000000000;
  const million = Math.floor(num / 1000000);
  num %= 1000000;
  const thousand = Math.floor(num / 1000);
  num %= 1000;
  if (billion) parts.push(`${threeDigits(billion)} Billion`);
  if (million) parts.push(`${threeDigits(million)} Million`);
  if (thousand) parts.push(`${threeDigits(thousand)} Thousand`);
  if (num) parts.push(threeDigits(num));
  return parts.join(' ');
}

const CURRENCY_LABELS = {
  INR: { major: 'Rupees', minor: 'Paise', indian: true },
  USD: { major: 'Dollars', minor: 'Cents', indian: false },
  EUR: { major: 'Euros', minor: 'Cents', indian: false },
  GBP: { major: 'Pounds', minor: 'Pence', indian: false },
  AED: { major: 'Dirhams', minor: 'Fils', indian: false },
  SGD: { major: 'Singapore Dollars', minor: 'Cents', indian: false },
  AUD: { major: 'Australian Dollars', minor: 'Cents', indian: false },
  CAD: { major: 'Canadian Dollars', minor: 'Cents', indian: false },
};

function amountInWords(amount, currency = 'INR') {
  const num = Math.max(0, Number(amount) || 0);
  const whole = Math.floor(num);
  const frac = Math.round((num - whole) * 100);
  const meta = CURRENCY_LABELS[currency] || { major: currency, minor: 'Cents', indian: false };
  const wordsFn = meta.indian ? integerToWordsIndian : integerToWordsWestern;

  let text = `${meta.major} ${wordsFn(whole)}`;
  if (frac > 0) {
    text += ` and ${wordsFn(frac)} ${meta.minor}`;
  }
  return `${text} Only`;
}

module.exports = { amountInWords };
