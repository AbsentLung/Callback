import type { PayInterval, PostedPay } from '../sources/types.js';

export type AnnualPay = { min: number | null; max: number | null; currency: string | null };

// Q24: hourly × 40 h × 52 wk, and the same working-year basis for the others.
const perYear: Record<PayInterval | 'biweekly', number> = {
  year: 1, month: 12, biweekly: 26, week: 52, day: 260, hour: 2080,
};

// Below or above these, a parsed number is more likely a typo or not pay at all.
const minPlausible = 10_000;
const maxPlausible = 5_000_000;

export function annualize(pay: PostedPay | null): AnnualPay | null {
  if (!pay) return null;
  const f = perYear[pay.interval];
  const min = pay.min == null ? null : Math.round(pay.min * f);
  const max = pay.max == null ? null : Math.round(pay.max * f);
  return plausible(min, max) ? { min, max, currency: pay.currency } : null;
}

function plausible(min: number | null, max: number | null): boolean {
  const ok = (n: number | null) => n == null || (n >= minPlausible && n <= maxPlausible);
  return (min != null || max != null) && ok(min) && ok(max) && (min == null || max == null || min <= max);
}

const symbols: Record<string, string> = { $: 'USD', '£': 'GBP', '€': 'EUR' };
const amount = String.raw`([$£€])?\s?(\d{1,3}(?:[,.]\d{3})+|\d+(?:\.\d+)?)\s?([kK])?`;
const range = new RegExp(String.raw`${amount}\s*(?:—|–|-|to)\s*${amount}(?:\s*([A-Z]{3})\b)?`, 'g');
const single = new RegExp(
  String.raw`([$£€])\s?(\d{1,3}(?:[,.]\d{3})+|\d+(?:\.\d+)?)\s?([kK])?\s*(?:/|per\s+|an?\s+)?(hour|hr|year|yr|annum|month|week|biweekly|day)\b`,
  'i',
);

// Pay is introduced by one of these; benefits ("HRA up to $10,000 per year") are not.
const payWords = /salary|\bpay\b|compensation|wage|\brate\b|\bbase\b|earnings|\bote\b|\brange\b/i;
const introducedAsPay = (text: string, at: number) => payWords.test(text.slice(Math.max(0, at - 80), at));

function toNumber(digits: string, k: string | undefined): number {
  // "114.000" and "114,000" are both thousands; "52.50" is a decimal.
  const n = /[,.]\d{3}$/.test(digits) ? Number(digits.replace(/[,.]/g, '')) : Number(digits);
  return k ? n * 1000 : n;
}

function intervalFromText(s: string): PayInterval | 'biweekly' {
  const t = s.toLowerCase();
  if (/biweekly|bi-weekly/.test(t)) return 'biweekly';
  if (/hour|\/hr|hourly/.test(t)) return 'hour';
  if (/month/.test(t)) return 'month';
  if (/week/.test(t)) return 'week';
  if (/\bday\b|daily/.test(t)) return 'day';
  return 'year';
}

function scaled(min: number, max: number, interval: PayInterval | 'biweekly', currency: string | null): AnnualPay | null {
  const f = perYear[interval];
  const pay = { min: Math.round(min * f), max: Math.round(max * f), currency };
  return plausible(pay.min, pay.max) ? pay : null;
}

// First posted pay range in free text; null when nothing reads clearly as pay.
export function parseSalaryText(text: string): AnnualPay | null {
  for (const m of text.matchAll(range)) {
    const [whole, sym1, n1, k1, sym2, n2, k2, code] = m;
    const sym = sym1 ?? sym2;
    if ((!sym && !code) || !introducedAsPay(text, m.index)) continue;
    const context = text.slice(Math.max(0, m.index - 40), m.index + whole.length + 20);
    const pay = scaled(toNumber(n1!, k1 ?? k2), toNumber(n2!, k2), intervalFromText(context), code ?? symbols[sym!] ?? null);
    if (pay) return pay;
  }
  const s = text.match(single);
  if (!s || !introducedAsPay(text, s.index!)) return null;
  const n = toNumber(s[2]!, s[3]);
  return scaled(n, n, intervalFromText(s[4]!), symbols[s[1]!] ?? null);
}
