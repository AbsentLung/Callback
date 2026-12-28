import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

const DATABASE_URL = 'postgres://u:p@127.0.0.1:5433/db';

describe('loadConfig', () => {
  it('defaults the Core port', () => {
    expect(loadConfig({ DATABASE_URL }).corePort).toBe(4000);
    expect(loadConfig({ DATABASE_URL }).coreHost).toBe('127.0.0.1');
    expect(loadConfig({ DATABASE_URL, CORE_HOST: '0.0.0.0' }).coreHost).toBe('0.0.0.0');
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

describe('loadConfig apply', () => {
  it('keeps dry run on unless it is set to false', () => {
    expect(loadConfig({ DATABASE_URL }).apply.dryRun).toBe(true);
    expect(loadConfig({ DATABASE_URL, APPLY_DRY_RUN: 'false' }).apply.dryRun).toBe(false);
    expect(() => loadConfig({ DATABASE_URL, APPLY_DRY_RUN: 'off' })).toThrow();
  });

  it('defaults the wait for a human to 30 minutes', () => {
    expect(loadConfig({ DATABASE_URL }).apply.humanWaitMs).toBe(30 * 60_000);
  });
});

describe('loadConfig core client', () => {
  it('points at the local Core port by default and needs a long token', () => {
    expect(loadConfig({ DATABASE_URL, CORE_PORT: '4100' }).core).toEqual({ url: 'http://127.0.0.1:4100', serviceToken: undefined });
    expect(() => loadConfig({ DATABASE_URL, CORE_SERVICE_TOKEN: 'short' })).toThrow();
    expect(loadConfig({ DATABASE_URL, CORE_SERVICE_TOKEN: '' }).core.serviceToken).toBeUndefined();
  });
});
