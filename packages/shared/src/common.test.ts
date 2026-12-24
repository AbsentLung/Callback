import { describe, expect, it } from 'vitest';
import { idSchema } from './common.js';

describe('idSchema', () => {
  it('accepts positive integers only', () => {
    expect(idSchema.safeParse(1).success).toBe(true);
    expect(idSchema.safeParse(0).success).toBe(false);
    expect(idSchema.safeParse(1.5).success).toBe(false);
  });
});
