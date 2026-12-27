import { pgEnum } from 'drizzle-orm/pg-core';

export const planEnum = pgEnum('plan', ['owner', 'free']);
export const applyModeEnum = pgEnum('apply_mode', ['A', 'B', 'C']);
export const autopilotEnum = pgEnum('autopilot', ['answeredOnly', 'confident']);
export const genderEnum = pgEnum('gender', ['male', 'female', 'nonBinary', 'declined']);
export const raceEnum = pgEnum('race', [
  'hispanicOrLatino', 'white', 'blackOrAfricanAmerican', 'asian',
  'nativeHawaiianOrPacificIslander', 'americanIndianOrAlaskaNative', 'twoOrMore', 'declined',
]);
export const veteranEnum = pgEnum('veteran', ['protectedVeteran', 'notVeteran', 'declined']);
export const disabilityEnum = pgEnum('disability', ['yes', 'no', 'declined']);
export const degreeEnum = pgEnum('degree', [
  'highSchool', 'associate', 'bachelor', 'master', 'doctorate', 'other',
]);
export const workSetupEnum = pgEnum('work_setup', ['remote', 'hybrid', 'onsite', 'unknown']);
export const locationKindEnum = pgEnum('location_kind', [
  'region', 'country', 'state', 'metro', 'city', 'borough', 'neighborhood',
]);
export const matchStateEnum = pgEnum('match_state', ['new', 'saved', 'skipped', 'applied']);
export const handoffEnum = pgEnum('handoff', ['login', 'newQuestions', 'unsupported']);
