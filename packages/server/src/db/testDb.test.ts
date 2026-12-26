import { describe, expect, it } from 'vitest';
import { assertTestDbName } from './testDb.js';

describe('assertTestDbName', () => {
  it('only allows databases named *_test', () => {
    expect(() => assertTestDbName('callback_test')).not.toThrow();
    expect(() => assertTestDbName('callback')).toThrow(/Refusing/);
    expect(() => assertTestDbName('test_callback')).toThrow(/Refusing/);
  });
});
