import type { ApplicationListItem } from '@callback/shared';

export const applications: ApplicationListItem[] = [
  { id: 1, title: 'Senior Backend Engineer', companyName: 'Ramp', mode: 'A', handoff: null, appliedAt: '2026-12-22T14:14:00Z' },
  { id: 2, title: 'Staff Engineer', companyName: 'Hex', mode: 'B', handoff: null, appliedAt: '2026-12-21T16:02:00Z' },
  { id: 3, title: 'Senior Software Engineer', companyName: 'Plaid', mode: 'C', handoff: null, appliedAt: '2026-12-20T11:40:00Z' },
  { id: 4, title: 'Staff Backend Engineer', companyName: 'Ramp', mode: 'A', handoff: null, appliedAt: '2026-12-18T09:30:00Z' },
  { id: 5, title: 'Software Engineer III', companyName: 'Acme', mode: 'A', handoff: 'newQuestions', appliedAt: null },
  { id: 6, title: 'Backend Engineer', companyName: 'Linear', mode: 'C', handoff: 'login', appliedAt: null },
];
