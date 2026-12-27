import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

describe('loadConfig', () => {
  it('defaults the Core port', () => {
    expect(loadConfig({}).corePort).toBe(4000);
  });

  it('rejects a bad port', () => {
    expect(() => loadConfig({ CORE_PORT: 'abc' })).toThrow();
  });
});
