import { z } from 'zod';

// The database enums are built from these lists, so API and DB can't drift.
export const plans = ['owner', 'free'] as const;
export const applyModes = ['A', 'B', 'C'] as const;
export const autopilotLevels = ['answeredOnly', 'confident'] as const;
export const genders = ['male', 'female', 'nonBinary', 'declined'] as const;
export const races = [
  'hispanicOrLatino', 'white', 'blackOrAfricanAmerican', 'asian',
  'nativeHawaiianOrPacificIslander', 'americanIndianOrAlaskaNative', 'twoOrMore', 'declined',
] as const;
export const veteranStatuses = ['protectedVeteran', 'notVeteran', 'declined'] as const;
export const disabilityStatuses = ['yes', 'no', 'declined'] as const;
export const degrees = ['highSchool', 'associate', 'bachelor', 'master', 'doctorate', 'other'] as const;
export const workSetups = ['remote', 'hybrid', 'onsite', 'unknown'] as const;
export const locationKinds = [
  'region', 'country', 'state', 'metro', 'city', 'borough', 'neighborhood',
] as const;
export const jobLevels = [
  'intern', 'junior', 'mid', 'senior', 'staff', 'principal', 'manager', 'director', 'executive', 'unknown',
] as const;
export const employmentTypes = ['fullTime', 'partTime', 'contract', 'intern', 'unknown'] as const;
// careerPage: one company's own ATS board; board: a job board listing many companies.
export const sourceKinds = ['careerPage', 'board'] as const;
export const matchStates = ['new', 'saved', 'skipped', 'applied'] as const;
// login also covers CAPTCHAs: both mean a person has to finish this in the browser. unclear: Submit was
// clicked but Apply can't tell whether it went through, so the user settles it before any retry.
export const handoffs = ['login', 'newQuestions', 'unsupported', 'unclear'] as const;
export const draftSources = ['answerBank', 'llm'] as const;
export const confidences = ['high', 'medium', 'low'] as const;
// Worked out from endedAt, mode and step, never stored: stopped once ended, waitingForReview for mode A's review.
export const applicationStatuses = ['running', 'waitingForReview', 'stopped'] as const;
// Apply reports these, in order, as SSE progress steps.
export const applySteps = ['opening', 'reading', 'drafting', 'waitingForYou', 'submitting'] as const;
// What the Activity screen lists. skipped = jobs a search profile's dealbreakers left out in one run.
export const activityKinds = ['fetchRun', 'rescore', 'dailyPick', 'skipped', 'applyStep', 'applyEnded'] as const;

export const planSchema = z.enum(plans);
export const applyModeSchema = z.enum(applyModes);
export const autopilotSchema = z.enum(autopilotLevels);
export const genderSchema = z.enum(genders);
export const raceSchema = z.enum(races);
export const veteranSchema = z.enum(veteranStatuses);
export const disabilitySchema = z.enum(disabilityStatuses);
export const degreeSchema = z.enum(degrees);
export const workSetupSchema = z.enum(workSetups);
export const locationKindSchema = z.enum(locationKinds);
export const jobLevelSchema = z.enum(jobLevels);
export const employmentTypeSchema = z.enum(employmentTypes);
export const matchStateSchema = z.enum(matchStates);
export const sourceKindSchema = z.enum(sourceKinds);
export const handoffSchema = z.enum(handoffs);
export const draftSourceSchema = z.enum(draftSources);
export const confidenceSchema = z.enum(confidences);
export const applyStepSchema = z.enum(applySteps);
export const applicationStatusSchema = z.enum(applicationStatuses);
export const activityKindSchema = z.enum(activityKinds);

export type ApplyMode = z.infer<typeof applyModeSchema>;
export type Handoff = z.infer<typeof handoffSchema>;
export type ApplicationStatus = z.infer<typeof applicationStatusSchema>;
export type Autopilot = z.infer<typeof autopilotSchema>;
export type ApplyStep = z.infer<typeof applyStepSchema>;
export type ActivityKind = z.infer<typeof activityKindSchema>;
