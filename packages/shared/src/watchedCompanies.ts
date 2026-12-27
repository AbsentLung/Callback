import { z } from 'zod';
import { idSchema } from './common.js';

// The ATS sources Fetch can read a company board from.
export const boardSourceNames = ['Greenhouse', 'Lever', 'Ashby'] as const;

export const companyBoardSchema = z.object({
  sourceId: idSchema,
  sourceName: z.string(),
  // The company's slug on that ATS, e.g. Greenhouse "gitlab".
  boardToken: z.string(),
});
export type CompanyBoard = z.infer<typeof companyBoardSchema>;

export const watchedCompanySchema = z.object({
  id: idSchema,
  name: z.string(),
  boards: z.array(companyBoardSchema),
});
export type WatchedCompany = z.infer<typeof watchedCompanySchema>;

// Watch a known company by id, or name a new one (matched to an existing company case-insensitively).
export const watchCompanyRequestSchema = z.union([
  z.strictObject({ companyId: idSchema }),
  z.strictObject({ name: z.string().trim().min(1).max(200) }),
]);
export type WatchCompanyRequest = z.infer<typeof watchCompanyRequestSchema>;

export const addBoardRequestSchema = z.strictObject({
  sourceId: idSchema,
  boardToken: z.string().trim().min(1).max(200).regex(/^[A-Za-z0-9._-]+$/, 'Letters, digits, dot, dash or underscore'),
});
export type AddBoardRequest = z.infer<typeof addBoardRequestSchema>;

export const companyIdParamsSchema = z.object({ companyId: z.coerce.number().int().positive() });
export const boardParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
  sourceId: z.coerce.number().int().positive(),
  boardToken: z.string().min(1).max(200),
});
