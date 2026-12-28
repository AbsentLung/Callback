import { readFileSync } from 'node:fs';
import type { JsonGetter } from './http.js';

export function loadFixture(name: string): unknown {
  return JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));
}

// Serves one canned body and records the URLs asked for.
export function fakeHttp(body: unknown): JsonGetter & { urls: string[] } {
  const urls: string[] = [];
  return {
    urls,
    async getJson(url) {
      urls.push(url);
      return structuredClone(body);
    },
  };
}

// Serves a recorded body per URL (a fixture shaped { url: body }); unknown URLs throw.
export function fakeHttpByUrl(bodies: Record<string, unknown>): JsonGetter & { urls: string[] } {
  const urls: string[] = [];
  return {
    urls,
    async getJson(url) {
      urls.push(url);
      if (!(url in bodies)) throw new Error(`no recording for ${url}`);
      return structuredClone(bodies[url]);
    },
  };
}
