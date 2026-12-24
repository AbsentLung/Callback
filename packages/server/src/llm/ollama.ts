import { z } from 'zod';
import type { LlmProvider, LlmRequest } from './llm.js';

const generateResponseSchema = z.object({ response: z.string() });

export type OllamaOptions = { baseUrl: string; model: string; fetch?: typeof fetch };

export function createOllamaProvider(opts: OllamaOptions): LlmProvider {
  const doFetch = opts.fetch ?? fetch;
  const url = new URL('/api/generate', opts.baseUrl);

  return {
    async generate(request: LlmRequest): Promise<string> {
      const res = await doFetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model: opts.model,
          prompt: request.prompt,
          system: request.system,
          stream: false,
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
    },
  };
}
