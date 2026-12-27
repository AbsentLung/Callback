import { describe, expect, it, vi } from 'vitest';
import { createPoliteHttp, SourceHttpError } from './http.js';

// Time stands still, so each recorded sleep is the wait asked for from the same start.
function fakeClock() {
  const sleeps: number[] = [];
  return {
    sleeps,
    now: () => 1_000_000,
    sleep: async (ms: number) => {
      sleeps.push(ms);
    },
  };
}

const okFetch = () => vi.fn<typeof fetch>(async () => new Response('{"ok":true}', { status: 200 }));

describe('polite HTTP client', () => {
  it('returns parsed JSON and sends a generic user agent', async () => {
    const fetchMock = okFetch();
    const http = createPoliteHttp({ fetch: fetchMock, ...fakeClock() });
    expect(await http.getJson('https://a.example/x')).toEqual({ ok: true });
    const headers = fetchMock.mock.calls[0]![1]!.headers as Record<string, string>;
    expect(headers['user-agent']).toBe('Callback/0.1 (personal job search)');
  });

  it('spaces requests to the same host, even when started together', async () => {
    const clock = fakeClock();
    const http = createPoliteHttp({ fetch: okFetch(), minIntervalMs: 1000, ...clock });
    await Promise.all([
      http.getJson('https://a.example/1'),
      http.getJson('https://a.example/2'),
      http.getJson('https://a.example/3'),
    ]);
    expect(clock.sleeps).toEqual([1000, 2000]);
  });

  it('does not make different hosts wait for each other', async () => {
    const clock = fakeClock();
    const http = createPoliteHttp({ fetch: okFetch(), minIntervalMs: 1000, ...clock });
    await http.getJson('https://a.example/1');
    await http.getJson('https://b.example/1');
    expect(clock.sleeps).toEqual([]);
  });

  it('throws SourceHttpError with the status on a failed response', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response('missing', { status: 404 }));
    const http = createPoliteHttp({ fetch: fetchMock, ...fakeClock() });
    const err = await http.getJson('https://a.example/x').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SourceHttpError);
    expect((err as SourceHttpError).status).toBe(404);
  });
});
