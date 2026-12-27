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

// Core's current detail response (exclusions as ids). Replaced by searchProfileViewSchema; remove once Core switches.
export const searchProfileDetailSchema = searchProfileSchema.extend({
  jobTitles: z.array(z.string()),
  locations: z.array(locationSchema),
  exclusions: exclusionsSchema,
});
export type SearchProfileDetail = z.infer<typeof searchProfileDetailSchema>;

const named = z.array(z.object({ id: idSchema, name: z.string() }));

// Exclusions as the client shows them: each list as { id, name } (company sizes use their label).
// Returned by GET /search-profiles/:id and POST /search-profiles/:id/exclusions/parse; PUTs still take ids.
export const namedExclusionsSchema = z.object({
  keywords: z.array(z.string()),
  companies: named,
  skills: named,
  markets: named,
  companySizes: named,
  sources: named,
});
export type NamedExclusions = z.infer<typeof namedExclusionsSchema>;

// GET /search-profiles returns an array of these.
export const searchProfileListItemSchema = searchProfileSchema.extend({ locations: z.array(locationSchema) });
export type SearchProfileListItem = z.infer<typeof searchProfileListItemSchema>;

// GET /search-profiles/:id (and the body returned by POST and PUT /search-profiles/:id).
export const searchProfileViewSchema = searchProfileListItemSchema.extend({
  jobTitles: z.array(z.string()),
  exclusions: namedExclusionsSchema,
});
export type SearchProfileView = z.infer<typeof searchProfileViewSchema>;

// PUT /search-profiles/:id: replaces the whole profile in one transaction and queues one rescore.
export const putSearchProfileSchema = profileFields.extend({
  jobTitles: putJobTitlesSchema.shape.titles,
  locationIds: ids,
  exclusions: exclusionsSchema,
});
export type PutSearchProfile = z.infer<typeof putSearchProfileSchema>;
