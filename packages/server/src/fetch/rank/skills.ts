// Finds which known skills a posting mentions. Short names (Go, AWS) match case-sensitively,
// so "go" in plain English doesn't count as the language.
export type SkillMatcher = (text: string) => Set<string>;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Lookarounds instead of \b so names ending in symbols (C++, C#, Node.js) still match whole.
function phrasePattern(phrase: string, ignoreCase: boolean): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{N}])${escape(phrase.trim())}(?![\\p{L}\\p{N}+#])`, ignoreCase ? 'iu' : 'u');
}

export function createSkillMatcher(skillNames: string[]): SkillMatcher {
  const patterns = skillNames.map((name) => [name.toLowerCase(), phrasePattern(name, name.length > 3)] as const);
  return (text) => new Set(patterns.filter(([, re]) => re.test(text)).map(([key]) => key));
}

// Dealbreaker keywords match as whole words, ignoring case.
export function mentions(text: string, phrase: string): boolean {
  return phrase.trim() !== '' && phrasePattern(phrase, true).test(text);
}
