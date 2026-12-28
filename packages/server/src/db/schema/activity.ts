import { index, integer, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { activityKindEnum, applyStepEnum, handoffEnum } from './enums.js';
import { applications, jobs } from './jobs.js';
import { sources } from './picklists.js';
import { searchProfiles } from './searchProfiles.js';
import { users } from './users.js';

// What the workers did and why, per user. message is display text only; nothing parses it.
export const userActivity = pgTable(
  'user_activity',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    userId: integer().notNull().references(() => users.id, { onDelete: 'cascade' }),
    at: timestamp({ withTimezone: true }).notNull().defaultNow(),
    kind: activityKindEnum().notNull(),
    message: text().notNull(),
    count: integer(),
    step: applyStepEnum(),
    handoff: handoffEnum(),
    // History outlives what it points at, so a deleted profile or job leaves the row with a null.
    applicationId: integer().references(() => applications.id, { onDelete: 'set null' }),
    searchProfileId: integer().references(() => searchProfiles.id, { onDelete: 'set null' }),
    jobId: integer().references(() => jobs.id, { onDelete: 'set null' }),
    sourceId: integer().references(() => sources.id, { onDelete: 'set null' }),
  },
  (t) => [index().on(t.userId, t.id), index().on(t.userId, t.kind, t.id)],
);
