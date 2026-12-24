import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

const DATABASE_URL = 'postgres://u:p@127.0.0.1:5433/db';

describe('loadConfig', () => {
  it('defaults the Core port', () => {
    expect(loadConfig({ DATABASE_URL }).corePort).toBe(4000);
  });

  it('rejects a bad port', () => {
    expect(() => loadConfig({ DATABASE_URL, CORE_PORT: 'abc' })).toThrow();
  });

  it('requires DATABASE_URL', () => {
    expect(() => loadConfig({})).toThrow();
  });
});

describe('loadConfig schedule time zone', () => {
  it("defaults to the machine's time zone", () => {
    const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
    expect(loadConfig({ DATABASE_URL }).scheduleTimeZone).toBe(local);
  });

  it('accepts an IANA zone and rejects junk', () => {
    const berlin = loadConfig({ DATABASE_URL, SCHEDULE_TZ: 'Europe/Berlin' });
    expect(berlin.scheduleTimeZone).toBe('Europe/Berlin');
    expect(() => loadConfig({ DATABASE_URL, SCHEDULE_TZ: 'Mars/Olympus' })).toThrow();
  });
});
