import { applicationListItemSchema, pageSchema, searchProfileSchema, type applyModes, type matchStates } from '@callback/shared';

// Assumptions until API.md says otherwise: the list is a cursor page, and apply returns the new application.
export const searchProfilesPageSchema = pageSchema(searchProfileSchema);
export const applyResponseSchema = applicationListItemSchema;

export type MatchState = (typeof matchStates)[number];
export type ApplyMode = (typeof applyModes)[number];
