import { applicationListItemSchema, type applyModes, type matchStates } from '@callback/shared';

// Assumption until API.md says otherwise: apply returns the new application.
export const applyResponseSchema = applicationListItemSchema;

export type MatchState = (typeof matchStates)[number];
export type ApplyMode = (typeof applyModes)[number];
