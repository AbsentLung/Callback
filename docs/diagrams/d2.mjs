import { Diagram, textSize } from './lib.mjs';
const d = new Diagram('2-data-model');
const W = 320, GX = 380, GY = 70;
const T = {
  users: ['id (PK)', 'email', 'fullName', 'phone', 'homeLocationId (FK)', 'postalCode', 'linkedinUrl', 'githubUrl', 'resumeKey', 'resumeName', 'resumeUploadedAt (nullable)', 'onboardedAt (nullable)', 'plan (enum)', 'companyCapMax (int, 3)', 'companyCapDays (int, 90)', 'defaultMode (enum A | B | C, A)', 'autopilot (enum)', 'skipCoverLetter (bool, true)'],
  user_questions: ['userId (FK, PK)', 'workAuthorized (bool)', 'needsSponsorship (bool)', 'desiredSalary (int)', 'startDate (date)', 'noticeDays (int)', 'willingToRelocate (bool)', 'canCommute (bool)', 'gender (enum)', 'race (enum)', 'veteran (enum)', 'disability (enum)', 'FileVault in v1; field encryption v3'],
  user_skills: ['userId (FK, PK)', 'skillId (FK, PK)', 'years (int)'],
  skills: ['id (PK)', 'name'],
  user_work_history: ['id (PK)', 'userId (FK)', 'company', 'title', 'startDate (date)', 'endDate (date, null = now)'],
  user_education: ['id (PK)', 'userId (FK)', 'school', 'degree (enum)', 'fieldOfStudy', 'startDate (date)', 'endDate (date)', 'gpa (numeric, nullable)'],
  search_profiles: ['id (PK)', 'userId (FK)', 'name  (e.g. Senior SWE)', 'salaryFloor (int, annual)', 'salaryCeiling (int, nullable)', 'remoteOk (bool)', 'hybridOk (bool)', 'onsiteOk (bool)', 'fullTimeOk (bool, default true)', 'partTimeOk (bool, default false)', 'contractOk (bool, default false)', 'internOk (bool, default false)'],
  sp_job_titles: ['id (PK)', 'searchProfileId (FK)', 'title'],
  sp_locations: ['searchProfileId (FK, PK)', 'locationId (FK, PK)'],
  sp_exc_companies: ['searchProfileId (FK, PK)', 'companyId (FK, PK)'],
  sp_exc_skills: ['searchProfileId (FK, PK)', 'skillId (FK, PK)'],
  sp_exc_markets: ['searchProfileId (FK, PK)', 'marketId (FK, PK)'],
  markets: ['id (PK)', 'name  (Adtech, Gambling...)'],
  sp_exc_company_sizes: ['searchProfileId (FK, PK)', 'companySizeId (FK, PK)'],
  company_sizes: ['id (PK)', 'label  (Small, Medium...)', 'minEmployees (int)', 'maxEmployees (int, nullable)'],
  sp_exc_keywords: ['id (PK)', 'searchProfileId (FK)', 'keyword'],
  sp_exc_sources: ['searchProfileId (FK, PK)', 'sourceId (FK, PK)'],
  sources: ['id (PK)', 'name  (Greenhouse, Lever...)', 'kind  (careerPage | board)', 'lastCalledAt (nullable)'],
  matches: ['id (PK)', 'searchProfileId (FK)', 'jobId (FK)', 'score (real)', 'fitNote (text)', 'vote (smallint, +1 / -1)', 'state (enum)', 'pickedAt (nullable)'],
  jobs: ['id (PK)', 'companyId (FK)', 'sourceId (FK)', 'externalId', 'url', 'title', 'titleKey', 'summary', 'workSetup (enum)', 'employmentType (enum)', 'level (enum)', 'minYears (int)', 'salaryMin (int)', 'salaryMax (int)', 'currency', 'postedAt (nullable)', 'firstSeen', 'lastSeen', 'closedAt', 'duplicateOf (FK)', 'raw (jsonb)'],
  job_locations: ['jobId (FK, PK)', 'locationId (FK, PK)', 'remote (bool)'],
  locations: ['id (PK)', 'name', 'kind (enum: country,', 'state, city, hood...)', 'parentId (FK, nullable)', 'geonameId (unique, nullable)', 'population (nullable)'],
  location_ancestors: ['ancestorId (FK, PK)', 'descendantId (FK, PK)', 'depth (int)'],
  companies: ['id (PK)', 'name', 'nameKey  (unique, companyNameKey)', 'companySizeId (FK)', 'summary  (v5)', 'detailsCheckedAt (timestamp, nullable)'],
  company_markets: ['companyId (FK, PK)', 'marketId (FK, PK)'],
  company_boards: ['companyId (FK)', 'sourceId (FK, PK)', 'boardToken (PK)'],
  user_watch_companies: ['userId (FK, PK)', 'companyId (FK, PK)'],
  source_items: ['sourceId (FK, PK)', 'itemId (PK, e.g. HN comment id)', 'seenAt'],
  applications: ['id (PK)', 'matchId (FK)', 'mode (enum A | B | C)', 'handoff (enum, nullable)', 'resumeKey', 'resumeName', 'coverLetterKey (nullable)', 'coverLetterName (nullable)', 'appliedAt (null = unfinished)', 'endedAt (null = running)', 'cancelledAt (nullable)', 'error (nullable)', 'dismissedAt (nullable)', 'step (enum, nullable)', 'stepMessage (nullable)', 'stepAt (nullable)', 'title', 'companyName', 'url', 'workSetup (enum)', 'salaryMin (int)', 'salaryMax (int)', 'location', 'summary'],
  application_answers: ['id (PK)', 'applicationId (FK)', 'question', 'answer'],
  application_drafts: ['id (PK)', 'applicationId (FK)', 'question', 'answer (null = needs you)', 'source (enum, nullable)', 'confidence (enum, nullable)', 'saveToBank (bool, false)', 'required (bool, false)'],
  user_activity: ['id (PK)', 'userId (FK)', 'at', 'kind (enum)', 'message', 'count (int, nullable)', 'step (enum, nullable)', 'handoff (enum, nullable)', 'applicationId (FK, nullable)', 'searchProfileId (FK, nullable)', 'jobId (FK, nullable)', 'sourceId (FK, nullable)'],
  user_answers: ['id (PK)', 'userId (FK)', 'question', 'answer', 'approved (bool)', 'firstUsedAt', 'createdAt'],
};
const rows = [
  ['user_work_history', 'user_education', 'user_questions', 'users', 'user_skills', 'skills', 'user_answers'],
  [null, 'user_activity', 'sp_job_titles', 'search_profiles', 'sp_locations', null, 'user_watch_companies'],
  ['sp_exc_keywords', 'sp_exc_sources', 'sp_exc_markets', 'matches', 'sp_exc_companies', 'sp_exc_skills', 'sp_exc_company_sizes'],
  [null, 'sources', 'markets', 'applications', 'jobs', 'companies', 'company_sizes'],
  [null, 'source_items', 'application_drafts', 'application_answers', null, 'company_boards', 'locations'],
  [null, null, 'company_markets', null, null, 'job_locations', 'location_ancestors'],
];
const gaps = [110, 200, 90, 90, 90, 90];
const body = (k) => {
  const c = T[k];
  if (c.length < 10) return c.map((f) => '- ' + f).join('\n');
  const lines = []; let cur = '';
  for (const f of c) { const add = cur ? cur + ', ' + f : f; if (add.length > 34 && cur) { lines.push(cur + ','); cur = f; } else cur = add; }
  lines.push(cur); return lines.join('\n');
};
const h = (k) => 60 + textSize(body(k), 15).h;
let y = 40;
rows.forEach((row, r) => {
  row.forEach((k, i) => {
    if (!k) return;
    const x = 40 + i * GX;
    d.box(k, x, y, W, h(k));
    d.text(x + 18, y + 14, k, { size: 19 });
    d.text(x + 18, y + 46, body(k), { size: 15 });
  });
  y += Math.max(...row.filter(Boolean).map(h)) + gaps[r];
});
const L = (a, b, o) => d.link(a, b, o);
const S = d.shapes;
const over = (from, to, lift, fx) => { const u = S[from], t = S[to], gy = u.y - lift;
  d.arrow([[u.x + fx, u.y - 8], [u.x + fx, gy], [t.x + t.width / 2, gy], [t.x + t.width / 2, t.y - 8]], { sharp: true }); };
L('users', 'user_questions'); L('users', 'user_skills'); L('skills', 'user_skills');
over('users', 'user_education', 18, 60); over('users', 'user_work_history', 36, 30);
L('users', 'search_profiles'); L('search_profiles', 'sp_job_titles'); L('search_profiles', 'sp_locations');
for (const k of ['sp_exc_keywords', 'sp_exc_company_sizes', 'sp_exc_sources', 'sp_exc_markets', 'matches', 'sp_exc_companies', 'sp_exc_skills']) L('search_profiles', k);
L('sources', 'sp_exc_sources'); L('company_sizes', 'sp_exc_company_sizes'); L('company_sizes', 'companies'); L('markets', 'sp_exc_markets'); L('companies', 'sp_exc_companies'); L('skills', 'sp_exc_skills');
L('matches', 'applications'); L('matches', 'jobs'); L('companies', 'jobs'); L('locations', 'job_locations'); L('locations', 'location_ancestors');
{ const j = S.jobs, t = S.job_locations, gx = t.x - 30, ty = t.y + t.height / 2;
  d.arrow([[j.x + j.width - 20, j.y + j.height + 8], [j.x + j.width - 20, j.y + j.height + 30], [gx, j.y + j.height + 30], [gx, ty], [t.x - 8, ty]], { sharp: true }); }
{ const a = S.locations, b = S.sp_locations, rx = a.x + a.width + 50, ay = a.y + 40, by = b.y + b.height / 2;
  d.arrow([[a.x + a.width + 8, ay], [rx, ay], [rx, by], [b.x + b.width + 8, by]], { sharp: true }); }
L('applications', 'application_answers'); L('applications', 'application_drafts');
L('users', 'user_watch_companies'); L('companies', 'user_watch_companies'); L('companies', 'company_boards'); L('companies', 'company_markets'); L('markets', 'company_markets'); L('sources', 'company_boards'); L('sources', 'source_items');
over('users', 'user_answers', 18, 260);
L('users', 'user_activity');
const ix = 40, iy = S.application_answers.y;
d.text(ix, iy, 'indexes', { size: 19 });
d.text(ix, iy + 32, [
  'jobs: unique (sourceId, externalId)',
  'jobs: (companyId, titleKey), (lastSeen)',
  'matches: unique (searchProfileId, jobId)',
  'matches: (searchProfileId, state, score), (jobId)',
  'applications: (matchId), (appliedAt); check: appliedAt or cancelledAt set ⇒ endedAt set',
  'user_activity: (userId, id), (userId, kind, id)',
  'user_answers: (userId), trigram on question and on answer',
  'job_locations, sp_locations: (locationId)',
  'locations: (parentId); location_ancestors: (descendantId)',
  
  'companies: unique (name)',
  'company_boards: (companyId); user_watch_companies: (companyId); company_markets: (marketId)',
  'sources, skills: unique (name)',
].join('\n'), { size: 15 });
d.write('out');
