import type { ApplicationListItem, Location, Match, Me, SearchProfile } from '@callback/shared';

type MockMatch = Match & { searchProfileId: number; summary: string };

const manhattan: Location = { id: 10, name: 'Manhattan', kind: 'borough', path: ['New York City', 'New York', 'United States'] };
const nyc: Location = { id: 11, name: 'New York City', kind: 'city', path: ['New York', 'United States'] };
const us: Location = { id: 1, name: 'US', kind: 'country', path: [] };

let nextId = 100;
export function match(
  searchProfileId: number,
  company: string,
  title: string,
  score: number,
  opts: Partial<Pick<Match, 'state' | 'vote' | 'fitNote'>> & {
    where?: Location;
    remote?: boolean;
    workSetup?: Match['job']['workSetup'];
    salary?: [number, number] | null;
    daysAgo?: number;
  } = {},
): MockMatch {
  const id = nextId++;
  const salary = opts.salary === undefined ? [180_000, 220_000] : opts.salary;
  return {
    id,
    searchProfileId,
    score,
    fitNote: opts.fitNote ?? null,
    vote: opts.vote ?? null,
    state: opts.state ?? 'new',
    summary: `${company} is hiring a ${title}. You'll own services end to end and work closely with product.`,
    job: {
      id: id + 1000,
      title,
      url: `https://jobs.example.com/${company.toLowerCase()}/${id}`,
      workSetup: opts.workSetup ?? 'hybrid',
      salaryMin: salary?.[0] ?? null,
      salaryMax: salary?.[1] ?? null,
      currency: salary ? 'USD' : null,
      firstSeen: new Date(Date.now() - (opts.daysAgo ?? 1) * 86_400_000).toISOString(),
      closedAt: null,
      company: { id: id + 2000, name: company },
      locations: [{ ...(opts.where ?? manhattan), remote: opts.remote ?? false }],
    },
  };
}

function seed() {
  return {
    me: {
      id: 1, email: 'joey@example.com', fullName: 'Joey', phone: null, homeLocationId: 10, postalCode: null,
      linkedinUrl: null, githubUrl: null, companyCapMax: 3, companyCapDays: 90, defaultMode: 'A',
      autopilot: 'answeredOnly', skipCoverLetter: false, plan: 'owner', hasResume: true,
    } satisfies Me,
    searchProfiles: [
      { id: 1, name: 'Senior SWE', salaryFloor: 180_000, salaryCeiling: null, remoteOk: true, hybridOk: true, onsiteOk: false, fullTimeOk: true, partTimeOk: false, contractOk: false, internOk: false },
      { id: 2, name: 'Staff, remote', salaryFloor: 210_000, salaryCeiling: null, remoteOk: true, hybridOk: false, onsiteOk: false, fullTimeOk: true, partTimeOk: false, contractOk: false, internOk: false },
    ] satisfies SearchProfile[],
    matches: [
      match(1, 'Ramp', 'Senior Backend Engineer', 92, { salary: [190_000, 240_000], daysAgo: 2, fitNote: 'Node + Postgres payments team; queues like your Textline work' }),
      match(1, 'Hex', 'Staff Engineer', 88, { where: us, remote: true, workSetup: 'remote', salary: [210_000, 260_000], fitNote: 'TypeScript backend on a data product, small team' }),
      match(1, 'Acme', 'Software Engineer III', 74, { where: nyc, workSetup: 'unknown', salary: [180_000, 210_000], fitNote: 'Good stack match; office location not listed' }),
      match(1, 'Mercury', 'Senior Software Engineer', 71, { fitNote: 'Banking APIs in TypeScript' }),
      match(1, 'Datadog', 'Senior Engineer, Queues', 69, { workSetup: 'onsite', fitNote: 'Queue internals; on-site five days' }),
      match(1, 'Plaid', 'Senior Software Engineer', 66, { salary: [200_000, 250_000], fitNote: 'Payments infra close to your Textline work' }),
      match(1, 'Notion', 'Backend Engineer', 61, { fitNote: 'Sync engine work, less backend-heavy' }),
      match(1, 'Stealth', 'Founding Engineer', 40, { salary: null, fitNote: 'No salary listed' }),
      match(1, 'Linear', 'Senior Backend Engineer', 85, { state: 'saved', vote: 1 }),
      match(1, 'Vercel', 'Senior Engineer', 80, { state: 'saved' }),
      match(1, 'Retool', 'Software Engineer', 70, { state: 'saved' }),
      match(1, 'Coinbase', 'Senior Engineer', 77, { state: 'skipped', vote: -1 }),
      match(1, 'Hex', 'Senior Engineer', 83, { state: 'applied' }),
      match(2, 'Figma', 'Staff Engineer', 90, { where: us, remote: true, workSetup: 'remote', salary: [230_000, 280_000] }),
    ],
    applications: [
      { id: 1, title: 'Senior Backend Engineer', companyName: 'Ramp', mode: 'A', handoff: null, appliedAt: '2026-12-22T14:14:00Z' },
      { id: 2, title: 'Staff Engineer', companyName: 'Hex', mode: 'B', handoff: null, appliedAt: '2026-12-21T16:02:00Z' },
      { id: 3, title: 'Senior Software Engineer', companyName: 'Plaid', mode: 'C', handoff: null, appliedAt: '2026-12-20T11:40:00Z' },
      { id: 4, title: 'Staff Backend Engineer', companyName: 'Ramp', mode: 'A', handoff: null, appliedAt: '2026-12-18T09:30:00Z' },
      { id: 5, title: 'Software Engineer III', companyName: 'Acme', mode: 'A', handoff: 'newQuestions', appliedAt: null },
      { id: 6, title: 'Backend Engineer', companyName: 'Linear', mode: 'C', handoff: 'login', appliedAt: null },
    ] as ApplicationListItem[],
    // Companies already at the cap (3 per 90 days), so apply is refused.
    cappedCompanies: ['Plaid'],
  };
}

export let db = seed();

// Handlers mutate db; tests reset it so each starts from the same data.
export function resetDb() {
  nextId = 100;
  db = seed();
}
