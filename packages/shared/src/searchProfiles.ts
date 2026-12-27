import { z } from 'zod';
import { idSchema, patchOf } from './common.js';
import { locationSchema } from './picklists.js';

const profileFields = z.object({
  name: z.string().trim().min(1).max(100),
  salaryFloor: z.number().int().min(0),
  salaryCeiling: z.number().int().min(0).nullable(),
  remoteOk: z.boolean(),
  hybridOk: z.boolean(),
  onsiteOk: z.boolean(),
  fullTimeOk: z.boolean(),
  partTimeOk: z.boolean(),
  contractOk: z.boolean(),
  internOk: z.boolean(),
});

export const createSearchProfileSchema = profileFields.partial().required({
  name: true,
  salaryFloor: true,
});
export const patchSearchProfileSchema = patchOf(profileFields);
export const searchProfileSchema = profileFields.extend({ id: idSchema });
export type SearchProfile = z.infer<typeof searchProfileSchema>;

const ids = z.array(idSchema).max(500);

export const putJobTitlesSchema = z.object({
  titles: z.array(z.string().trim().min(1).max(200)).max(50),
});
export const putLocationsSchema = z.object({ locationIds: ids });
export const exclusionsSchema = z.object({
  keywords: z.array(z.string().trim().min(1).max(100)).max(200),
  companyIds: ids,
  skillIds: ids,
  marketIds: ids,
  companySizeIds: ids,
  sourceIds: ids,
});
export type Exclusions = z.infer<typeof exclusionsSchema>;

// Plain-English dealbreakers in; the response is exclusionsSchema, not saved.
export const parseExclusionsSchema = z.object({ text: z.string().trim().min(1).max(2000) });

export const searchProfileDetailSchema = searchProfileSchema.extend({
  jobTitles: z.array(z.string()),
  locations: z.array(locationSchema),
  exclusions: exclusionsSchema,
});
export type SearchProfileDetail = z.infer<typeof searchProfileDetailSchema>;
