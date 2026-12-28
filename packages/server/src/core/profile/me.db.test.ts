import { meViewSchema } from '@callback/shared';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { locations, users } from '../../db/schema/index.js';
import { createTestApp, resetDb, type TestApp } from '../testApp.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
beforeEach(() => resetDb(t.db));
afterAll(() => t.close());

const call = (method: 'GET' | 'PATCH' | 'PUT', url: string, payload?: object) =>
  t.app.inject({ method, url: `/api/v1${url}`, payload });

describe('/me', () => {
  it('returns the seeded user without the storage key', async () => {
    const res = await call('GET', '/me');
    expect(res.statusCode).toBe(200);
    const me = res.json();
    expect(me).toMatchObject({
      email: 'joey@example.com', plan: 'owner', defaultMode: 'A', companyCapMax: 3,
      companyCapDays: 90, skipCoverLetter: true, hasResume: false,
    });
    expect(me).not.toHaveProperty('resumeKey');
    expect(me).toMatchObject({ homeLocation: null, resumeName: null, resumeUploadedAt: null, onboardedAt: null });
    expect(meViewSchema.safeParse(me).success).toBe(true);
  });

  it('returns the home location with its path, nearest parent first', async () => {
    const [brooklyn] = await t.db.select().from(locations).where(eq(locations.name, 'Brooklyn'));
    await call('PATCH', '/me', { homeLocationId: brooklyn!.id });
    expect((await call('GET', '/me')).json().homeLocation).toEqual({
      id: brooklyn!.id, name: 'Brooklyn', kind: 'borough',
      path: ['New York City', 'New York City Area', 'New York', 'United States', 'North America'],
    });
  });

  it('updates settings and contact details', async () => {
    const [brooklyn] = await t.db.select().from(locations).where(eq(locations.name, 'Brooklyn'));
    const res = await call('PATCH', '/me', {
      phone: '555-0100', homeLocationId: brooklyn!.id, companyCapMax: 2, defaultMode: 'B',
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      phone: '555-0100', homeLocationId: brooklyn!.id, companyCapMax: 2, defaultMode: 'B',
    });
  });

  it('records onboarding once: onboarded: true sets onboardedAt only while it is empty', async () => {
    const first = await call('PATCH', '/me', { onboarded: true });
    expect(first.statusCode).toBe(200);
    const at = first.json().onboardedAt;
    expect(Date.parse(at)).toBeGreaterThan(Date.now() - 60_000);
    expect((await call('PATCH', '/me', { onboarded: true, fullName: 'J' })).json()).toMatchObject({ onboardedAt: at, fullName: 'J' });
    expect((await call('PATCH', '/me', { fullName: 'K' })).json().onboardedAt).toBe(at);
    expect((await call('PATCH', '/me', { onboarded: false })).statusCode).toBe(400);
    const [row] = await t.db.select({ onboardedAt: users.onboardedAt }).from(users);
    expect(row!.onboardedAt!.toISOString()).toBe(at);
  });

  it('rejects an unknown location, an empty patch and plan changes', async () => {
    expect((await call('PATCH', '/me', { homeLocationId: 999999 })).json()).toEqual({
      error: 'Unknown location',
    });
    expect((await call('PATCH', '/me', {})).statusCode).toBe(400);
    await call('PATCH', '/me', { plan: 'free', fullName: 'J' });
    expect((await call('GET', '/me')).json().plan).toBe('owner');
  });

  it('returns 409 when the email belongs to another user', async () => {
    await t.db.insert(users).values({ email: 'taken@example.com', fullName: 'Other' });
    const res = await call('PATCH', '/me', { email: 'taken@example.com' });
    expect(res.statusCode).toBe(409);
    expect((await call('GET', '/me')).json().email).toBe('joey@example.com');
  });
});

describe('/me/questions', () => {
  it('starts with everything unanswered', async () => {
    const res = await call('GET', '/me/questions');
    expect(Object.values(res.json()).every((v) => v === null)).toBe(true);
  });

  it('replaces all answers on PUT', async () => {
    const answers = {
      workAuthorized: true, needsSponsorship: false, desiredSalary: 200000,
      startDate: '2027-02-01', noticeDays: 14, willingToRelocate: false, canCommute: true,
      gender: 'declined', race: 'declined', veteran: 'notVeteran', disability: 'declined',
    };
    expect((await call('PUT', '/me/questions', answers)).statusCode).toBe(200);
    expect((await call('GET', '/me/questions')).json()).toEqual(answers);

    await call('PUT', '/me/questions', { ...answers, desiredSalary: null });
    expect((await call('GET', '/me/questions')).json().desiredSalary).toBeNull();
  });

  it('rejects a partial or invalid body', async () => {
    expect((await call('PUT', '/me/questions', { workAuthorized: true })).statusCode).toBe(400);
  });
});
