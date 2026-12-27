import { describe, expect, it } from 'vitest';
import { slopProblems } from './slop.js';

describe('slopProblems', () => {
  it('passes a plain, specific answer', () => {
    expect(slopProblems('I rewrote our billing retries in Go. Failed charges dropped by a third over two months.')).toEqual([]);
  });

  it('flags banned phrases, naming them', () => {
    expect(slopProblems('I would love to delve into a fast-paced environment.')).toEqual([
      'uses "delve", "fast-paced environment"',
    ]);
  });

  it('flags more than one em dash, but allows one', () => {
    expect(slopProblems('I led it — start to finish.')).toEqual([]);
    expect(slopProblems('I led it — start to finish — and shipped.')).toEqual(['uses more than one em dash']);
  });

  it('flags generic openers', () => {
    expect(slopProblems('As a seasoned engineer, I build APIs.')).toEqual(['starts with a generic opener']);
    expect(slopProblems('I’m excited to join.')).toEqual(['starts with a generic opener']);
  });

  it('flags four or more sentences of nearly equal length', () => {
    expect(slopProblems('I build web apps daily. I write tests for everything. I review code each morning. I ship small changes often.'))
      .toEqual(['every sentence is about the same length']);
    expect(slopProblems('I build web apps. I write tests for nearly everything I touch at work. I review. I ship small changes.'))
      .toEqual([]);
  });
});
