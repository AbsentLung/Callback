import {
  addUserSkillSchema, createEducationSchema, createWorkHistorySchema, type Education, patchEducationSchema,
  patchMeSchema, patchWorkHistorySchema, type ResumeParseResult, userQuestionsSchema, type WorkHistory,
} from '@callback/shared';
import { http, HttpResponse } from 'msw/http';
import { z } from 'zod';
import { API_URL } from '../api/client';
import { db } from './db';
import { picklists } from './picklists';

const invalid = (issues: unknown) => HttpResponse.json({ error: 'Invalid request', issues }, { status: 400 });
const notFound = (what: string) => HttpResponse.json({ error: `${what} not found` }, { status: 404 });
let nextRowId = 100;

// What the mock resume "contains": the parse proposes it whatever file was uploaded.
export const parsedResume: ResumeParseResult = {
  basics: { fullName: 'Joey Bennett', email: 'joey@example.com', phone: '(555) 555-0100', linkedinUrl: null, githubUrl: 'https://github.com/AbsentLung' },
  skills: [{ name: 'TypeScript', years: 8 }, { name: 'Redis', years: 4 }],
  workHistory: [{ company: 'Northwind Labs', title: 'Senior Software Engineer', startDate: '2018-04-01', endDate: '2024-09-30' }],
  education: [],
  dropped: 1,
  truncated: false,
};

// What Core reads from a LinkedIn export: Profile.csv's place matched Brooklyn; Contoso is already on the profile.
export const linkedinExport: ResumeParseResult = {
  basics: { fullName: 'Joey Bennett', email: 'joey@example.com', phone: null, linkedinUrl: 'https://www.linkedin.com/in/joey-example', githubUrl: null },
  skills: [{ name: 'TypeScript', years: null }, { name: 'PostgreSQL', years: null }],
  workHistory: [
    { company: 'Contoso', title: 'Software Engineer', startDate: '2014-06-01', endDate: '2018-03-31' },
    { company: 'Fabrikam', title: 'Software Engineering Intern', startDate: '2013-06-01', endDate: '2013-08-01' },
  ],
  education: [{ school: 'Harbor Point Community College', degree: 'associate', fieldOfStudy: null, startDate: '2008-09-01', endDate: '2010-05-01', gpa: null }],
  homeLocation: { id: 12, name: 'Brooklyn' },
  dropped: 0,
  truncated: false,
};

// Work history and education: list, add, edit, remove, like Core's routes.
function historyRoutes<Row extends { id: number }>(
  path: string,
  rows: () => Row[],
  create: z.ZodType<Omit<Row, 'id'>>,
  patch: z.ZodType<Partial<Omit<Row, 'id'>>>,
) {
  const url = `${API_URL}/me/${path}`;
  return [
    http.get(url, () => HttpResponse.json(rows())),
    http.post(url, async ({ request }) => {
      const body = create.safeParse(await request.json());
      if (!body.success) return invalid(body.error.issues);
      const row = { ...body.data, id: nextRowId++ } as Row;
      rows().push(row);
      return HttpResponse.json(row, { status: 201 });
    }),
    http.patch(`${url}/:id`, async ({ params, request }) => {
      const row = rows().find((r) => r.id === Number(params.id));
      if (!row) return notFound('Entry');
      const body = patch.safeParse(await request.json());
      if (!body.success) return invalid(body.error.issues);
      Object.assign(row, body.data);
      return HttpResponse.json(row);
    }),
    http.delete(`${url}/:id`, ({ params }) => {
      const list = rows();
      const at = list.findIndex((r) => r.id === Number(params.id));
      if (at < 0) return notFound('Entry');
      list.splice(at, 1);
      return new HttpResponse(null, { status: 204 });
    }),
  ];
}

export const profileHandlers = [
  http.patch(`${API_URL}/me`, async ({ request }) => {
    const body = patchMeSchema.safeParse(await request.json());
    if (!body.success) return invalid(body.error.issues);
    const { homeLocationId, onboarded, ...fields } = body.data;
    const homeLocation = homeLocationId ? picklists.locations.find((l) => l.id === homeLocationId) : null;
    if (homeLocation === undefined) return HttpResponse.json({ error: 'Unknown location' }, { status: 400 });
    Object.assign(db.me, fields, homeLocationId === undefined ? {} : { homeLocationId, homeLocation });
    // Like Core will: the server sets the time.
    if (onboarded) db.me.onboardedAt = new Date().toISOString();
    return HttpResponse.json(db.me);
  }),

  http.get(`${API_URL}/me/questions`, () => HttpResponse.json(db.questions)),
  http.put(`${API_URL}/me/questions`, async ({ request }) => {
    const body = userQuestionsSchema.safeParse(await request.json());
    if (!body.success) return invalid(body.error.issues);
    db.questions = body.data;
    return HttpResponse.json(db.questions);
  }),

  http.put(`${API_URL}/me/resume`, async ({ request }) => {
    // React Native's FormData type has no get(), so read the file name from the raw multipart body.
    const name = /name="file"; filename="([^"]+)"/.exec(await request.text())?.[1];
    if (!name) return HttpResponse.json({ error: 'Attach a file' }, { status: 400 });
    Object.assign(db.me, { hasResume: true, resumeName: name, resumeUploadedAt: new Date().toISOString() });
    return HttpResponse.json(db.me);
  }),
  // Like Core: 400 unless it's a ZIP. The mock goes by the file name; Core reads the ZIP itself.
  http.post(`${API_URL}/me/linkedin-import`, async ({ request }) => {
    const name = /name="file"; filename="([^"]+)"/.exec(await request.text())?.[1];
    if (!name?.toLowerCase().endsWith('.zip')) return HttpResponse.json({ error: 'Upload the ZIP file from LinkedIn’s data export' }, { status: 400 });
    return HttpResponse.json(linkedinExport);
  }),
  http.post(`${API_URL}/me/resume/parse`, () =>
    db.me.hasResume ? HttpResponse.json(parsedResume) : notFound('Resume')),

  http.get(`${API_URL}/me/skills`, () => HttpResponse.json(db.skills)),
  // Like Core: posting a skill you already have updates its years.
  http.post(`${API_URL}/me/skills`, async ({ request }) => {
    const body = addUserSkillSchema.safeParse(await request.json());
    if (!body.success) return invalid(body.error.issues);
    const input = body.data;
    const known = 'skillId' in input
      ? picklists.skills.find((s) => s.id === input.skillId)
      : picklists.skills.find((s) => s.name.toLowerCase() === input.name.toLowerCase());
    if ('skillId' in input && !known) return notFound('Skill');
    // A new name becomes a new skill; the shared picklist isn't touched, so tests stay independent.
    const skill = known ?? { id: nextRowId++, name: 'name' in input ? input.name : '' };
    const saved = { skillId: skill.id, name: skill.name, years: input.years };
    db.skills = [...db.skills.filter((s) => s.skillId !== skill.id), saved].sort((a, b) => a.name.localeCompare(b.name));
    return HttpResponse.json(saved, { status: 201 });
  }),
  http.delete(`${API_URL}/me/skills/:skillId`, ({ params }) => {
    if (!db.skills.some((s) => s.skillId === Number(params.skillId))) return notFound('Skill');
    db.skills = db.skills.filter((s) => s.skillId !== Number(params.skillId));
    return new HttpResponse(null, { status: 204 });
  }),

  ...historyRoutes<WorkHistory>('work-history', () => db.workHistory, createWorkHistorySchema, patchWorkHistorySchema),
  ...historyRoutes<Education>('education', () => db.education, createEducationSchema, patchEducationSchema),
];
