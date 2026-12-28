import { pgEnum } from 'drizzle-orm/pg-core';
import {
  activityKinds, applyModes, applySteps, autopilotLevels, confidences, degrees, disabilityStatuses, draftSources,
  employmentTypes, genders, handoffs, jobLevels, locationKinds, matchStates, plans, races, sourceKinds, veteranStatuses,
  workSetups,
} from '@callback/shared';

export const planEnum = pgEnum('plan', plans);
export const applyModeEnum = pgEnum('apply_mode', applyModes);
export const autopilotEnum = pgEnum('autopilot', autopilotLevels);
export const genderEnum = pgEnum('gender', genders);
export const raceEnum = pgEnum('race', races);
export const veteranEnum = pgEnum('veteran', veteranStatuses);
export const disabilityEnum = pgEnum('disability', disabilityStatuses);
export const degreeEnum = pgEnum('degree', degrees);
export const workSetupEnum = pgEnum('work_setup', workSetups);
export const locationKindEnum = pgEnum('location_kind', locationKinds);
export const jobLevelEnum = pgEnum('job_level', jobLevels);
export const employmentTypeEnum = pgEnum('employment_type', employmentTypes);
export const matchStateEnum = pgEnum('match_state', matchStates);
export const sourceKindEnum = pgEnum('source_kind', sourceKinds);
export const handoffEnum = pgEnum('handoff', handoffs);
export const draftSourceEnum = pgEnum('draft_source', draftSources);
export const confidenceEnum = pgEnum('confidence', confidences);
export const applyStepEnum = pgEnum('apply_step', applySteps);
export const activityKindEnum = pgEnum('activity_kind', activityKinds);
