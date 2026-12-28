import type { PostedPay } from './types.js';

const amount = /([$€£])?\s?(\d{1,3}(?:,\d{3})*(?:\.\d+)?)\s?(k)?\b/gi;

// Free-text pay as job boards write it: "$80k to $160k", "220K–300K", "$25 USD/hour",
// "$3.5k–$5k/month", "$35,3k- $52k" (a decimal comma). Lowest and highest amounts found.
export function payOf(text: string): PostedPay | null {
  if (!/[$€£]|\d\s?k\b|\b(usd|eur|gbp)\b/i.test(text)) return null;
  const cleaned = text.replace(/(\d),(\d{1,2})\s?k\b/gi, '$1.$2k');
  const values: number[] = [];
  let symbol: string | undefined;
  for (const m of cleaned.matchAll(amount)) {
    const n = Number(m[2]!.replace(/,/g, '')) * (m[3] ? 1000 : 1);
    if (n > 0) values.push(n);
    symbol ??= m[1];
  }
  if (values.length === 0) return null;
  const code = /\b(usd|eur|gbp)\b/i.exec(text)?.[1]?.toUpperCase();
  const currency = code ?? (symbol === '€' ? 'EUR' : symbol === '£' ? 'GBP' : symbol === '$' ? 'USD' : null);
  const interval = /\/\s?h(ou)?r|per hour|hourly/i.test(text) ? 'hour' : /\/\s?mo(nth)?\b|per month|monthly/i.test(text) ? 'month' : 'year';
  return { min: Math.min(...values), max: Math.max(...values), currency, interval };
}
