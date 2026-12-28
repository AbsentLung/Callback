import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { companies, skills } from '../../db/schema/index.js';
import { createTestApp, type TestApp } from '../testApp.js';
import { companyRow } from '../../db/companies.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
  await t.db.insert(companies).values([companyRow('Acme'), companyRow('Big Acme Corp'), companyRow('Zeta')]);
  await t.db.insert(skills).values([{ name: '100% Rust' }, { name: '100 Rust' }]);
});
afterAll(() => t.close());

const get = async (url: string) => {
  const res = await t.app.inject({ method: 'GET', url: `/api/v1${url}` });
  expect(res.statusCode).toBe(200);
  return res.json();
};
const names = (rows: { name: string }[]) => rows.map((r) => r.name);

describe('picklists', () => {
  it('searches companies case-insensitively, prefix matches first', async () => {
    expect(names(await get('/companies?q=acme'))).toEqual(['Acme', 'Big Acme Corp']);
    expect((await get('/companies?q=zeta'))[0]).toMatchObject({ name: 'Zeta', companySizeId: null });
  });

  it('matches % and _ literally', async () => {
    expect(names(await get('/skills?q=100%25'))).toEqual(['100% Rust']);
    expect(await get('/skills?q=_')).toEqual([]);
  });

  it('caps results and lists without a query too', async () => {
    const all = await get('/skills');
    expect(all.length).toBeGreaterThan(0);
    expect(all.length).toBeLessThanOrEqual(25);
  });

  it('returns locations with their parent path, nearest first', async () => {
    const [brooklyn] = await get('/locations?q=brooklyn');
    expect(brooklyn).toMatchObject({
      name: 'Brooklyn',
      kind: 'borough',
      path: ['New York City', 'New York City Area', 'New York', 'United States', 'North America'],
    });
    const york = await get('/locations?q=new york');
    expect(york.length).toBeGreaterThan(1);
    expect(york.every((l: { name: string }) => /new york/i.test(l.name))).toBe(true);
  });

  it('lists markets, sources and company sizes in full', async () => {
    expect((await get('/markets')).length).toBeGreaterThan(0);
    expect(names(await get('/sources'))).toContain('Greenhouse');
    const sizes = await get('/company-sizes');
    expect(sizes[0]).toMatchObject({ label: 'Startup', minEmployees: 1 });
  });

  it('rejects an overlong query', async () => {
    const res = await t.app.inject({ method: 'GET', url: `/api/v1/skills?q=${'a'.repeat(201)}` });
    expect(res.statusCode).toBe(400);
  });
});
