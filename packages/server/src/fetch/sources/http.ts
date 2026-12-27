export interface JsonGetter {
  getJson(url: string): Promise<unknown>;
}

export class SourceHttpError extends Error {
  constructor(
    readonly status: number,
    readonly url: string,
  ) {
    super(`GET ${url} failed with HTTP ${status}`);
    this.name = 'SourceHttpError';
  }
}

export type PoliteHttpOptions = {
  fetch?: typeof fetch;
  minIntervalMs?: number;
  timeoutMs?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
};

// Generic name only: no personal details go out with requests.
const userAgent = 'Callback/0.1 (personal job search)';

const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Spaces requests to the same host at least minIntervalMs apart, even when called concurrently.
export function createPoliteHttp(options: PoliteHttpOptions = {}): JsonGetter {
  const doFetch = options.fetch ?? fetch;
  const minIntervalMs = options.minIntervalMs ?? 1500;
  const timeoutMs = options.timeoutMs ?? 30_000;
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? realSleep;
  const nextSlotByHost = new Map<string, number>();

  async function waitTurn(host: string): Promise<void> {
    const t = now();
    const slot = Math.max(t, nextSlotByHost.get(host) ?? 0);
    nextSlotByHost.set(host, slot + minIntervalMs);
    if (slot > t) await sleep(slot - t);
  }

  return {
    async getJson(url) {
      await waitTurn(new URL(url).host);
      const res = await doFetch(url, {
        headers: { accept: 'application/json', 'user-agent': userAgent },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) throw new SourceHttpError(res.status, url);
      return res.json();
    },
  };
}
