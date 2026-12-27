// Only years tied to experience count: "5+ years of (professional) experience", "3 years experience".
// The gap before "experience" can't cross a sentence or hold another number ("grown 10x in 2 years").
const yearsOfExperience =
  /\b(?:at least|minimum of|over|more than)?\s*(\d{1,2})\s*\+?\s*(?:(?:-|–|to)\s*\d{1,2}\s*\+?\s*)?years?(?=\s+(?:(?:of|in)\b[^.!?…;\n\d]{0,60}?)?\bexperience\b)/gi;

// Postings list several such lines; the biggest minimum is the real bar.
export function minYears(text: string): number | null {
  let best: number | null = null;
  for (const m of text.matchAll(yearsOfExperience)) {
    const n = Number(m[1]);
    if (n >= 1 && n <= 20 && (best === null || n > best)) best = n;
  }
  return best;
}
