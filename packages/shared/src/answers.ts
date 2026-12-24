import { z } from 'zod';
import { idSchema, patchOf, timestampSchema } from './common.js';

const answerFields = z.object({
  question: z.string().trim().min(1).max(2000),
  answer: z.string().trim().min(1).max(10000),
});

export const createAnswerSchema = answerFields;
export const patchAnswerSchema = patchOf(answerFields.extend({ approved: z.boolean() }));
export const answerSchema = answerFields.extend({
  id: idSchema,
  approved: z.boolean(),
  firstUsedAt: timestampSchema.nullable(),
});
export type Answer = z.infer<typeof answerSchema>;
