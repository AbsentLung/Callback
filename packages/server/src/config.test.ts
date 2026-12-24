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
