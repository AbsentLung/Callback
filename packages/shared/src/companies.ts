// Legal-form words dropped from the end, so "Acme, Inc." and "Acme" are one company.
const legalSuffixes = /(\s+(inc|incorporated|llc|ltd|limited|corp|corporation|co|gmbh|plc|ag|bv|sa))+$/;

// The one key companies are matched by, wherever a company is created (Core or Fetch).
// Migration 0005 backfills existing rows with the same rule in SQL; keep the two in step.
export function companyNameKey(name: string): string {
  const key = name.toLowerCase().replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(legalSuffixes, '');
  return key || name.trim().toLowerCase();
}
