import { sql } from 'drizzle-orm';
import {
  boolean, date, index, integer, numeric, pgTable, primaryKey, text, timestamp,
} from 'drizzle-orm/pg-core';
import {
  applyModeEnum, autopilotEnum, degreeEnum, disabilityEnum, genderEnum, planEnum, raceEnum,
  veteranEnum,
} from './enums.js';
import { companies, locations, skills } from './picklists.js';

export const users = pgTable('users', {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  email: text().notNull().unique(),
  fullName: text().notNull(),
  phone: text(),
  homeLocationId: integer().references(() => locations.id),
  postalCode: text(),
  linkedinUrl: text(),
  githubUrl: text(),
  resumeKey: text(),
  // The filename the user uploaded, for display and downloads.
  resumeName: text(),
  resumeUploadedAt: timestamp({ withTimezone: true }),
  // Set once, when onboarding is finished; null means show onboarding.
  onboardedAt: timestamp({ withTimezone: true }),
  plan: planEnum().notNull().default('free'),
  companyCapMax: integer().notNull().default(3),
  companyCapDays: integer().notNull().default(90),
  defaultMode: applyModeEnum().notNull().default('A'),
  autopilot: autopilotEnum().notNull().default('answeredOnly'),
  skipCoverLetter: boolean().notNull().default(true),
});

const userId = () => integer().notNull().references(() => users.id, { onDelete: 'cascade' });

// Field-level encryption is deferred to v3; v1 relies on FileVault.
export const userQuestions = pgTable('user_questions', {
  userId: userId().primaryKey(),
  workAuthorized: boolean(),
  needsSponsorship: boolean(),
  desiredSalary: integer(),
  startDate: date(),
  noticeDays: integer(),
  willingToRelocate: boolean(),
  canCommute: boolean(),
  gender: genderEnum(),
  race: raceEnum(),
  veteran: veteranEnum(),
  disability: disabilityEnum(),
});

export const userSkills = pgTable(
  'user_skills',
  {
    userId: userId(),
    skillId: integer().notNull().references(() => skills.id),
    years: integer(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.skillId] })],
);

export const userWorkHistory = pgTable('user_work_history', {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  userId: userId(),
  company: text().notNull(),
  title: text().notNull(),
  startDate: date().notNull(),
  endDate: date(),
});

export const userEducation = pgTable('user_education', {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  userId: userId(),
  school: text().notNull(),
  degree: degreeEnum().notNull(),
  fieldOfStudy: text(),
  startDate: date(),
  endDate: date(),
  // Postgres returns numeric as a string; mode 'number' converts it on read.
  gpa: numeric({ precision: 3, scale: 2, mode: 'number' }),
});

export const userAnswers = pgTable(
  'user_answers',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    userId: userId(),
    question: text().notNull(),
    answer: text().notNull(),
    approved: boolean().notNull().default(false),
    firstUsedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index().on(t.userId),
    index('user_answers_question_trgm_idx').using('gin', sql`${t.question} gin_trgm_ops`),
    index('user_answers_answer_trgm_idx').using('gin', sql`${t.answer} gin_trgm_ops`),
  ],
);

// Q16: the companies a user picked by hand; their boards are what gets fetched.
export const userWatchCompanies = pgTable(
  'user_watch_companies',
  {
    userId: userId(),
    companyId: integer().notNull().references(() => companies.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.companyId] }), index().on(t.companyId)],
);
