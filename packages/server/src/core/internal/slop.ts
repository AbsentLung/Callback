// Q31: phrases that make an answer read as machine-written.
const bannedPhrases = [
  'thrilled', 'delve', 'passionate about leveraging', 'fast-paced environment', 'fast paced environment',
  'excited to apply', 'leverage my', 'leveraging my', 'synergy', 'synergies', 'game changer', 'game-changer',
  'testament to', 'ever-evolving', 'ever evolving', 'in today\'s', 'dynamic team', 'tapestry',
  'navigate the complexities', 'unwavering', 'cutting-edge', 'cutting edge', 'seamlessly', 'i hope this',
  'look no further', 'wealth of experience', 'proven track record',
];

const genericOpeners = [
  /^as an? /, /^i am excited/, /^i'm excited/, /^i am writing/, /^thank you for/, /^great question/,
  /^certainly/, /^absolutely/, /^in today's/, /^i would be honored/,
];

const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;

function sentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => wordCount(s) > 0);
}

// Four or more sentences all within a few words of each other read as generated.
function uniformLengths(text: string): boolean {
  const lengths = sentences(text).map(wordCount);
  if (lengths.length < 4) return false;
  return Math.max(...lengths) - Math.min(...lengths) <= 3;
}

// Problems in plain words, so the model can be told what to fix; empty means the answer passes.
export function slopProblems(answer: string): string[] {
  const text = answer.toLowerCase().replace(/[’]/g, "'").trim();
  const problems: string[] = [];
  const found = bannedPhrases.filter((p) => text.includes(p));
  if (found.length) problems.push(`uses ${found.map((p) => `"${p}"`).join(', ')}`);
  if ((answer.match(/—/g) ?? []).length > 1) problems.push('uses more than one em dash');
  if (genericOpeners.some((re) => re.test(text))) problems.push('starts with a generic opener');
  if (uniformLengths(answer)) problems.push('every sentence is about the same length');
  return problems;
}
