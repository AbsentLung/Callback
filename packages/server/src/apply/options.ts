// Drafts are free text; a select, radio or dropdown only accepts one of its listed options.
export function matchOption(options: string[], answer: string): string | null {
  const a = answer.trim().toLowerCase();
  return options.find((o) => o.toLowerCase() === a) ?? null;
}
