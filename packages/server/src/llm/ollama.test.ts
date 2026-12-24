import { describe, expect, it, vi } from 'vitest';
import { createOllamaProvider } from './ollama.js';

function fakeFetch(status: number, body: unknown) {
  return vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));
}

const llmWith = (fetchMock: typeof fetch) =>
  createOllamaProvider({ baseUrl: 'http://127.0.0.1:11434', model: 'qwen3:4b', fetch: fetchMock });

describe('Ollama provider (mocked fetch)', () => {
  it('posts a non-streaming generate request and returns the text', async () => {
    const fetchMock = fakeFetch(200, { response: 'Hello', done: true });
    const text = await llmWith(fetchMock).generate({
      system: 'Be brief.', prompt: 'Hi', json: true, temperature: 0.2,
    });
    expect(text).toBe('Hello');

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe('http://127.0.0.1:11434/api/generate');
    expect(JSON.parse(String(init?.body))).toEqual({
      model: 'qwen3:4b',
      prompt: 'Hi',
      system: 'Be brief.',
      stream: false,
      format: 'json',
      options: { temperature: 0.2 },
    });
  });

  it('throws on an HTTP error', async () => {
    const llm = llmWith(fakeFetch(404, { error: 'model not found' }));
    await expect(llm.generate({ prompt: 'Hi' })).rejects.toThrow(/Ollama 404/);
  });

  it('throws on an unexpected response shape', async () => {
    const llm = llmWith(fakeFetch(200, { text: 'nope' }));
    await expect(llm.generate({ prompt: 'Hi' })).rejects.toThrow();
  });
});
