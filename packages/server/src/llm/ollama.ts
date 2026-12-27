import { z } from 'zod';
import type { LlmProvider, LlmRequest } from './llm.js';

const generateResponseSchema = z.object({ response: z.string() });

export type OllamaOptions = {
  baseUrl: string;
  model: string;
  timeoutMs: number;
  fetch?: typeof fetch;
};

export function createOllamaProvider(opts: OllamaOptions): LlmProvider {
  const doFetch = opts.fetch ?? fetch;
  const url = new URL('/api/generate', opts.baseUrl);

  async function generate(request: LlmRequest, signal: AbortSignal): Promise<string> {
    const res = await doFetch(url, {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: opts.model,
        prompt: request.prompt,
        system: request.system,
        stream: false,
        // qwen3 otherwise reasons before answering, which is slow on an 8GB Mac.
        think: false,
        ...(request.json ? { format: 'json' } : {}),
        ...(request.temperature === undefined
          ? {}
          : { options: { temperature: request.temperature } }),
      }),
    });
    if (!res.ok) {
      const detail = (await res.text()).slice(0, 200);
      throw new Error(`Ollama ${res.status}: ${detail}`);
    }
    return generateResponseSchema.parse(await res.json()).response;
  }

  return {
    async generate(request) {
      // Covers the whole call, body included, so a stuck model can't hang Apply.
      const signal = AbortSignal.timeout(opts.timeoutMs);
      try {
        return await generate(request, signal);
      } catch (err) {
        if (signal.aborted) {
          throw new Error(`Ollama timed out after ${opts.timeoutMs} ms`, { cause: err });
        }
        throw err;
      }
    },
  };
}
