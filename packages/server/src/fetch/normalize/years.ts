const yearsPhrase =
  /\b(?:at least|minimum of|over|more than)?\s*(\d{1,2})\s*\+?\s*(?:(?:-|–|to)\s*\d{1,2}\s*\+?\s*)?years?\b(?!\s+(?:old|ago))/gi;

// Postings list several "N+ years" lines; the biggest minimum is the real bar.
export function minYears(text: string): number | null {
  let best: number | null = null;
  for (const m of text.matchAll(yearsPhrase)) {
    const n = Number(m[1]);
    if (n >= 1 && n <= 20 && (best === null || n > best)) best = n;
  }
  return best;
}
