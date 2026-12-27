export type Stint = { startDate: string; endDate: string | null };

const msPerYear = 365.25 * 86_400_000;

// Years worked, counting overlapping jobs once; null when there's no usable work history.
export function yearsOfExperience(stints: Stint[], now: Date): number | null {
  const spans = stints
    .map((s) => [Date.parse(s.startDate), s.endDate ? Date.parse(s.endDate) : now.getTime()] as const)
    .filter(([start, end]) => Number.isFinite(start) && Number.isFinite(end) && end > start)
    .sort((a, b) => a[0] - b[0]);
  if (spans.length === 0) return null;
  let total = 0;
  let [curStart, curEnd] = spans[0]!;
  for (const [start, end] of spans.slice(1)) {
    if (start > curEnd) {
      total += curEnd - curStart;
      [curStart, curEnd] = [start, end];
    } else {
      curEnd = Math.max(curEnd, end);
    }
  }
  return (total + curEnd - curStart) / msPerYear;
}
