import type {
  ApplicationDetail, ApplicationDraft, BankAnswer, Education, Location, Match, MeView, SearchProfileView, UserQuestions, UserSkill, WatchedCompany, WorkHistory,
} from '@callback/shared';
import { manhattan, nyc, us, williamsburg } from './picklists';

// Stored fields only; handlers derive unansweredDrafts and capUsed like Core would.
export type MockApplication = Omit<ApplicationDetail, 'drafts' | 'unansweredDrafts' | 'capUsed'> & {
  dismissedAt: string | null;
};
export type MockDraft = ApplicationDraft & { applicationId: number };

type MockMatch = Match & { searchProfileId: number; summary: string };

const noExclusions: SearchProfileView['exclusions'] = { keywords: [], companies: [], skills: [], markets: [], companySizes: [], sources: [] };

let nextId = 100;
let nextDraftId = 1;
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

export function application(
  id: number,
  companyName: string,
  title: string,
  mode: MockApplication['mode'],
  handoff: MockApplication['handoff'],
  appliedAt: string | null,
  job: Partial<Pick<MockApplication, 'matchId' | 'url' | 'workSetup' | 'salaryMin' | 'salaryMax' | 'location' | 'summary' | 'answers' | 'status' | 'error'>> = {},
): MockApplication {
  return {
    id, companyName, title, mode, handoff, appliedAt,
    matchId: id + 500,
    url: `https://jobs.example.com/${companyName.toLowerCase()}/${id}`,
    workSetup: 'hybrid', salaryMin: 190_000, salaryMax: 240_000, location: 'Manhattan',
    summary: `${companyName} is hiring a ${title}.`,
    hasCoverLetter: false,
    resumeName: 'Joey_Resume_2026.pdf',
    dismissedAt: null,
    answers: [],
    // Seeded attempts have all ended; newQuestions is waiting on drafts.
    status: handoff === 'newQuestions' ? 'waitingForReview' : 'stopped',
    error: null,
    ...job,
  };
}

// The wireframe's five questions: two saved answers, two LLM drafts, one it couldn't draft.
export function draftsFor(applicationId: number, company: string): MockDraft[] {
  const rows: Omit<ApplicationDraft, 'id'>[] = [
    { question: 'Are you authorized to work in the US?', answer: 'Yes', source: 'answerBank', confidence: 'high', saveToBank: false, required: true },
    { question: 'Desired salary', answer: '$175,000', source: 'answerBank', confidence: 'high', saveToBank: false, required: false },
    { question: `Why do you want to work at ${company}?`, answer: `The backend work at ${company} (payments, queues, rate limits) is close to what I built at Northwind Labs.`, source: 'llm', confidence: 'medium', saveToBank: true, required: true },
    { question: 'Tell us about a system you designed end to end.', answer: 'At Northwind Labs I led the SMS inbox integration: queues, flush jobs, and round-robin rate limiting.', source: 'llm', confidence: 'medium', saveToBank: false, required: false },
    { question: 'Are you comfortable with on-call one week per month?', answer: null, source: null, confidence: null, saveToBank: true, required: true },
  ];
  return rows.map((row) => ({ ...row, id: nextDraftId++, applicationId }));
}

// Typed return, so seeded values widen to the full SearchProfileView types.
function searchProfiles(): SearchProfileView[] {
  return [
    { id: 1, name: 'Senior SWE', salaryFloor: 180_000, salaryCeiling: null, remoteOk: true, hybridOk: true, onsiteOk: false, fullTimeOk: true, partTimeOk: false, contractOk: false, internOk: false,
      jobTitles: ['Senior Software Engineer', 'Staff Backend Engineer'], locations: [manhattan, williamsburg, us], exclusions: { ...noExclusions, markets: [{ id: 1, name: 'Crypto' }], companies: [{ id: 1, name: 'Meta' }] } },
    { id: 2, name: 'Staff, remote', salaryFloor: 210_000, salaryCeiling: null, remoteOk: true, hybridOk: false, onsiteOk: false, fullTimeOk: true, partTimeOk: false, contractOk: false, internOk: false,
      jobTitles: ['Staff Engineer'], locations: [us], exclusions: noExclusions },
  ];
}

// Typed return, so handlers can add boards and companies.
function watched(): WatchedCompany[] {
  return [
    { id: 3, name: 'Hex', boards: [] },
    { id: 2, name: 'Ramp', boards: [{ sourceId: 1, sourceName: 'Ashby', boardToken: 'ramp' }] },
  ];
}

// Typed return, so the seed is checked but handlers can still change it.
function aboutYou(): { questions: UserQuestions; skills: UserSkill[]; workHistory: WorkHistory[]; education: Education[] } {
  return {
    questions: {
      workAuthorized: true, needsSponsorship: false, desiredSalary: 175_000, startDate: '2027-02-01', noticeDays: 0,
      willingToRelocate: false, canCommute: true, gender: null, race: null, veteran: null, disability: null,
    },
    skills: [{ skillId: 2, name: 'TypeScript', years: 8 }, { skillId: 3, name: 'Postgres', years: 7 }],
    workHistory: [
      { id: 1, company: 'Northwind Labs', title: 'Senior Software Engineer', startDate: '2018-04-01', endDate: '2024-09-30' },
      { id: 2, company: 'Contoso', title: 'Software Engineer', startDate: '2014-06-01', endDate: '2018-03-31' },
    ],
    education: [
      { id: 1, school: 'Lakeview State University', degree: 'bachelor', fieldOfStudy: 'Computer Engineering', startDate: null, endDate: '2014-05-31', gpa: null },
    ],
  };
}

function seed() {
  return {
    me: {
      id: 1, email: 'joey@example.com', fullName: 'Joey', phone: null, homeLocationId: williamsburg.id, postalCode: null,
      linkedinUrl: null, githubUrl: null, companyCapMax: 3, companyCapDays: 90, defaultMode: 'A',
      autopilot: 'answeredOnly', skipCoverLetter: false, plan: 'owner', hasResume: true,
      homeLocation: williamsburg, resumeName: 'resume.pdf', resumeUploadedAt: '2026-11-03T15:00:00Z',
      onboardedAt: null as string | null,
    } satisfies MeView,
    searchProfiles: searchProfiles(),
    matches: [
      match(1, 'Ramp', 'Senior Backend Engineer', 92, { salary: [190_000, 240_000], daysAgo: 2, fitNote: 'Node + Postgres payments team; queues like your Northwind Labs work' }),
      match(1, 'Hex', 'Staff Engineer', 88, { where: us, remote: true, workSetup: 'remote', salary: [210_000, 260_000], fitNote: 'TypeScript backend on a data product, small team' }),
      match(1, 'Acme', 'Software Engineer III', 74, { where: nyc, workSetup: 'unknown', salary: [180_000, 210_000], fitNote: 'Good stack match; office location not listed' }),
      match(1, 'Mercury', 'Senior Software Engineer', 71, { fitNote: 'Banking APIs in TypeScript' }),
      match(1, 'Datadog', 'Senior Engineer, Queues', 69, { workSetup: 'onsite', fitNote: 'Queue internals; on-site five days' }),
      match(1, 'Plaid', 'Senior Software Engineer', 66, { salary: [200_000, 250_000], fitNote: 'Payments infra close to your Northwind Labs work' }),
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
      application(1, 'Ramp', 'Senior Backend Engineer', 'A', null, '2026-12-22T14:14:00Z', {
        answers: [
          { id: 1, question: 'Authorized to work in the US?', answer: 'Yes' },
          { id: 2, question: 'Desired salary', answer: '$175,000' },
          { id: 3, question: 'Why Ramp?', answer: "I like that Ramp's product saves finance teams real hours." },
          { id: 4, question: 'A system you designed end to end', answer: 'At Northwind Labs I led the SMS inbox integration.' },
          { id: 5, question: 'On-call one week per month?', answer: 'Yes' },
        ],
      }),
      application(2, 'Hex', 'Staff Engineer', 'B', null, '2026-12-21T16:02:00Z', { location: 'Remote (US)', workSetup: 'remote', salaryMin: 210_000, salaryMax: 260_000 }),
      application(3, 'Plaid', 'Senior Software Engineer', 'C', null, '2026-12-20T11:40:00Z'),
      application(4, 'Ramp', 'Staff Backend Engineer', 'A', null, '2026-12-18T09:30:00Z', { salaryMin: 230_000, salaryMax: 280_000 }),
      application(5, 'Acme', 'Software Engineer III', 'A', 'newQuestions', null),
      application(6, 'Linear', 'Backend Engineer', 'C', 'login', null),
    ],
    drafts: draftsFor(5, 'Acme'),
    ...aboutYou(),
    // Companies already at the cap (3 per 90 days), so apply is refused.
    cappedCompanies: ['Plaid'],
    watchedCompanies: watched(),
    answerBank: answerBank(),
  };
}

// Oldest first here; the handlers sort. One unapproved, as a draft saved but not yet approved would be.
function answerBank(): BankAnswer[] {
  const rows: [string, string, boolean, string][] = [
    ['Are you authorized to work in the US?', 'Yes', true, '2026-12-03T15:00:00Z'],
    ['Desired salary', '$185,000', true, '2026-12-03T15:05:00Z'],
    ['Why are you leaving your current role?', 'I’m between roles and looking for a growing team where I can own a backend system end to end.', true, '2026-12-10T15:00:00Z'],
    ['Tell us about a project you led.', 'At Northwind Labs I led the SMS inbox integration: queues, flush jobs and round-robin rate limiting.', true, '2026-12-12T15:00:00Z'],
    ['Are you comfortable with on-call?', 'Yes, one week a month is fine.', false, '2026-12-20T15:00:00Z'],
  ];
  return rows.map(([question, answer, approved, createdAt], i) => ({ id: i + 1, question, answer, approved, createdAt, firstUsedAt: null }));
}

export let db = seed();

// Handlers mutate db; tests reset it so each starts from the same data.
export function resetDb() {
  nextId = 100;
  nextDraftId = 1;
  db = seed();
}
