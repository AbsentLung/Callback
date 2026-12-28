import { z } from 'zod';
import { cursorQuerySchema, idSchema, pageSchema, patchOf, timestampSchema } from './common.js';

const answerFields = z.object({
  question: z.string().trim().min(1).max(2000),
  answer: z.string().trim().min(1).max(10000),
});

export const createAnswerSchema = answerFields;
export const patchAnswerSchema = patchOf(answerFields.extend({ approved: z.boolean() }));
export type PatchAnswer = z.infer<typeof patchAnswerSchema>;
export const answerSchema = answerFields.extend({
  id: idSchema,
  approved: z.boolean(),
  firstUsedAt: timestampSchema.nullable(),
});
export type Answer = z.infer<typeof answerSchema>;

// What GET /answers lists. Kept apart from answerSchema until Core switches; then merge them.
export const bankAnswerSchema = answerSchema.extend({ createdAt: timestampSchema });
export type BankAnswer = z.infer<typeof bankAnswerSchema>;

// Newest first; with q, by relevance across questions and answers.
export const answersQuerySchema = cursorQuerySchema.extend({ q: z.string().trim().max(200).optional() });
export const answersPageSchema = pageSchema(bankAnswerSchema);
export type AnswersPage = z.infer<typeof answersPageSchema>;
