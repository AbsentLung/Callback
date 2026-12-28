import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn, boolean, check, index, integer, jsonb, pgTable, primaryKey, real, smallint,
  text, timestamp, uniqueIndex,
} from 'drizzle-orm/pg-core';
import {
  applyModeEnum, applyStepEnum, confidenceEnum, draftSourceEnum, employmentTypeEnum, handoffEnum, jobLevelEnum,
  matchStateEnum, workSetupEnum,
} from './enums.js';
import { companies, locations, sources } from './picklists.js';
import { searchProfiles } from './searchProfiles.js';

export const jobs = pgTable(
  'jobs',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    companyId: integer().notNull().references(() => companies.id),
    sourceId: integer().notNull().references(() => sources.id),
    externalId: text().notNull(),
    url: text().notNull(),
    title: text().notNull(),
    // Normalized title; same company + titleKey + a shared location marks a duplicate.
    titleKey: text().notNull(),
    summary: text(),
    workSetup: workSetupEnum().notNull().default('unknown'),
    employmentType: employmentTypeEnum().notNull().default('unknown'),
    level: jobLevelEnum().notNull().default('unknown'),
    minYears: integer(),
    salaryMin: integer(),
    salaryMax: integer(),
    currency: text(),
    // When the source says it was posted; firstSeen is only when we first fetched it.
    postedAt: timestamp({ withTimezone: true }),
    firstSeen: timestamp({ withTimezone: true }).notNull().defaultNow(),
    lastSeen: timestamp({ withTimezone: true }).notNull().defaultNow(),
    closedAt: timestamp({ withTimezone: true }),
    duplicateOf: integer().references((): AnyPgColumn => jobs.id),
    // Untouched source payload; app logic never reads it.
    raw: jsonb().notNull(),
  },
  (t) => [
    uniqueIndex().on(t.sourceId, t.externalId),
    index().on(t.companyId, t.titleKey),
    index().on(t.lastSeen),
  ],
);

export const jobLocations = pgTable(
  'job_locations',
  {
    jobId: integer().notNull().references(() => jobs.id, { onDelete: 'cascade' }),
    locationId: integer().notNull().references(() => locations.id),
    remote: boolean().notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.jobId, t.locationId] }), index().on(t.locationId)],
);

export const matches = pgTable(
  'matches',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    searchProfileId: integer().notNull().references(() => searchProfiles.id, { onDelete: 'cascade' }),
    jobId: integer().notNull().references(() => jobs.id),
    score: real().notNull(),
    fitNote: text(),
    vote: smallint(),
    state: matchStateEnum().notNull().default('new'),
    // Set by the daily pick on the ~10 it shows that morning.
    pickedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    uniqueIndex().on(t.searchProfileId, t.jobId),
    // "Not interested" skips a job across all of a user's profiles.
    index().on(t.jobId),
    index().on(t.searchProfileId, t.state, t.score),
    check('matches_vote_check', sql`${t.vote} in (-1, 1)`),
  ],
);

// One row per attempt (a retry is a new row). Job fields are a snapshot of the posting.
export const applications = pgTable(
  'applications',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    matchId: integer().notNull().references(() => matches.id),
    mode: applyModeEnum().notNull(),
    handoff: handoffEnum(),
    resumeKey: text().notNull(),
    // Copied from users.resumeName at apply time, like the job snapshot below.
    resumeName: text(),
    coverLetterKey: text(),
    // The uploaded file name, so Apply can attach it under its real name.
    coverLetterName: text(),
    appliedAt: timestamp({ withTimezone: true }),
    // Null while queued or running. Failed = ended with no appliedAt and no handoff.
    endedAt: timestamp({ withTimezone: true }),
    cancelledAt: timestamp({ withTimezone: true }),
    error: text(),
    // Hidden from the Applications screen by the user.
    dismissedAt: timestamp({ withTimezone: true }),
    // Apply's latest progress report, so a page that connects late (or reloads) still sees it.
    step: applyStepEnum(),
    stepMessage: text(),
    stepAt: timestamp({ withTimezone: true }),
    title: text().notNull(),
    companyName: text().notNull(),
    url: text().notNull(),
    workSetup: workSetupEnum().notNull(),
    salaryMin: integer(),
    salaryMax: integer(),
    location: text(),
    summary: text(),
  },
  (t) => [
    index().on(t.matchId),
    index().on(t.appliedAt),
    // A submitted or cancelled attempt has always ended.
    check('applications_applied_ended_check', sql`${t.appliedAt} IS NULL OR ${t.endedAt} IS NOT NULL`),
    check('applications_cancelled_ended_check', sql`${t.cancelledAt} IS NULL OR ${t.endedAt} IS NOT NULL`),
  ],
);

export const applicationAnswers = pgTable('application_answers', {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  applicationId: integer().notNull().references(() => applications.id, { onDelete: 'cascade' }),
  question: text().notNull(),
  answer: text().notNull(),
});

// Review drafts for an attempt not yet submitted; application_answers keeps only what was sent.
export const applicationDrafts = pgTable(
  'application_drafts',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    applicationId: integer().notNull().references(() => applications.id, { onDelete: 'cascade' }),
    question: text().notNull(),
    // Null = Apply couldn't draft it: "Needs you".
    answer: text(),
    source: draftSourceEnum(),
    confidence: confidenceEnum(),
    saveToBank: boolean().notNull().default(false),
    // As the form marks it; approve refuses a blank required answer.
    required: boolean().notNull().default(false),
  },
  (t) => [index().on(t.applicationId)],
);
