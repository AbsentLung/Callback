import type { Match } from '@callback/shared';

type Job = Match['job'];

const setupLabels: Record<Job['workSetup'], string | null> = {
  remote: null,
  hybrid: 'Hybrid',
  onsite: 'On-site',
  unknown: null,
};

// "$190-240K"; a lone figure shows as "$190K+".
export function formatSalary(min: number | null, max: number | null): string | null {
  const k = (n: number) => Math.round(n / 1000);
  if (min !== null && max !== null) return `$${k(min)}-${k(max)}K`;
  if (min !== null) return `$${k(min)}K+`;
  if (max !== null) return `up to $${k(max)}K`;
  return null;
}

export function formatPlace(job: Job): string {
  const [first, ...rest] = job.locations;
  if (!first) return job.workSetup === 'remote' ? 'Remote' : 'Location not listed';
  const place = first.remote ? `Remote (${first.name})` : first.name;
  return rest.length > 0 ? `${place} +${rest.length}` : place;
}

export function jobMeta(job: Job): string {
  const salary = formatSalary(job.salaryMin, job.salaryMax) ?? 'No salary listed';
  return [formatPlace(job), setupLabels[job.workSetup], salary].filter(Boolean).join(' · ');
}

export function postedAgo(iso: string, now = Date.now()): string {
  const days = Math.floor((now - Date.parse(iso)) / 86_400_000);
  if (days <= 0) return 'posted today';
  return `posted ${days}d ago`;
}
