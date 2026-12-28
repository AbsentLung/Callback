import type { z } from 'zod';
import {
  type ApplyResult, type ApplyStep, type ApplyTarget, type ApprovedAnswers, applyResultSchema, applyTargetSchema,
  approvedAnswersResponseSchema, draftAnswersRequestSchema, draftAnswersResponseSchema, type Id, progressEventSchema,
} from '@callback/shared';
import type { CoreClient, DraftAnswer, DraftQuestion } from './coreClient.js';

const defaultTimeoutMs = 30_000;
// Drafting may wait on the local LLM.
// Core may make two LLM calls of up to 120 s each for one request.
const draftTimeoutMs = 270_000;

export class CoreRequestError extends Error {
  constructor(readonly method: string, readonly path: string, readonly status: number, detail: string) {
    super(`Core ${method} ${path} failed with ${status}: ${detail.slice(0, 200)}`);
  }
}

/** Talks to Core's /internal/applications/:id routes; every body in and out is checked with the shared schemas. */
export class HttpCoreClient implements CoreClient {
  constructor(
    private readonly baseUrl: string,
    private readonly token: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  private async request<T>(method: 'GET' | 'POST', path: string, schema: z.ZodType<T> | null, body?: unknown, timeoutMs = defaultTimeoutMs): Promise<T | undefined> {
    const res = await this.fetchFn(new URL(`/api/v1/internal/applications/${path}`, this.baseUrl), {
      method,
      headers: { authorization: `Bearer ${this.token}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new CoreRequestError(method, path, res.status, await res.text());
    return schema ? schema.parse(await res.json()) : undefined;
  }

  async getApplication(id: Id): Promise<ApplyTarget> {
    return (await this.request('GET', `${id}`, applyTargetSchema))!;
  }

  async approvedAnswers(id: Id): Promise<ApprovedAnswers> {
    return (await this.request('GET', `${id}/answers`, approvedAnswersResponseSchema))!;
  }

  async draftAnswers(id: Id, questions: DraftQuestion[]): Promise<DraftAnswer[]> {
    const body = draftAnswersRequestSchema.parse({ questions });
    const res = (await this.request('POST', `${id}/draft-answers`, draftAnswersResponseSchema, body, draftTimeoutMs))!;
    // Answers are matched to fields by position, so a short or reordered reply is an error.
    if (res.answers.length !== questions.length || res.answers.some((a, i) => a.question !== questions[i]?.question)) {
      throw new Error('Core returned drafts that do not match the questions asked');
    }
    return res.answers;
  }

  async progress(id: Id, step: ApplyStep, message: string): Promise<void> {
    const event = progressEventSchema.parse({ step, message: message.slice(0, 1000), at: new Date().toISOString() });
    await this.request('POST', `${id}/progress`, null, event);
  }

  async result(id: Id, result: ApplyResult): Promise<void> {
    await this.request('POST', `${id}/result`, null, applyResultSchema.parse(result));
  }
}
