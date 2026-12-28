import { type AnyPgColumn, index, integer, pgTable, primaryKey, text, timestamp } from 'drizzle-orm/pg-core';
import { locationKindEnum, sourceKindEnum } from './enums.js';

export const skills = pgTable('skills', {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  name: text().notNull().unique(),
});

export const markets = pgTable('markets', {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  name: text().notNull().unique(),
});

export const sources = pgTable('sources', {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  name: text().notNull().unique(),
  kind: sourceKindEnum().notNull(),
  // When Fetch last called this board's feed, to space calls (Remotive: 4 a day at most).
  lastCalledAt: timestamp({ withTimezone: true }),
});

export const companySizes = pgTable('company_sizes', {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  label: text().notNull().unique(),
  minEmployees: integer().notNull(),
  maxEmployees: integer(),
});

export const companies = pgTable('companies', {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  name: text().notNull().unique(),
  // companyNameKey(name) from @callback/shared: how a board's "Acme Inc." finds the watched "Acme".
  nameKey: text().notNull().unique(),
  companySizeId: integer().references(() => companySizes.id),
  summary: text(),
  // When the model last read a posting for markets and size, so a company is asked only once.
  detailsCheckedAt: timestamp({ withTimezone: true }),
});

export const companyMarkets = pgTable(
  'company_markets',
  {
    companyId: integer().notNull().references(() => companies.id, { onDelete: 'cascade' }),
    marketId: integer().notNull().references(() => markets.id),
  },
  (t) => [primaryKey({ columns: [t.companyId, t.marketId] }), index().on(t.marketId)],
);

export const locations = pgTable(
  'locations',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    name: text().notNull(),
    kind: locationKindEnum().notNull(),
    parentId: integer().references((): AnyPgColumn => locations.id),
    // GeoNames id; null for hand-made places (regions, metros, most neighborhoods).
    geonameId: integer().unique(),
    // GeoNames population, to pick the main city when several share a name.
    population: integer(),
  },
  (t) => [index().on(t.parentId)],
);

export const locationAncestors = pgTable(
  'location_ancestors',
  {
    ancestorId: integer().notNull().references(() => locations.id, { onDelete: 'cascade' }),
    descendantId: integer().notNull().references(() => locations.id, { onDelete: 'cascade' }),
    depth: integer().notNull(),
  },
  (t) => [primaryKey({ columns: [t.ancestorId, t.descendantId] }), index().on(t.descendantId)],
);

// Where a company posts its jobs: the board token on each ATS (e.g. Greenhouse "gitlab").
export const companyBoards = pgTable(
  'company_boards',
  {
    companyId: integer().notNull().references(() => companies.id, { onDelete: 'cascade' }),
    sourceId: integer().notNull().references(() => sources.id),
    boardToken: text().notNull(),
  },
  (t) => [primaryKey({ columns: [t.sourceId, t.boardToken] }), index().on(t.companyId)],
);

// Feed items a board source already handled (a Hacker News comment id), so later fetches skip
// them, including comments that held no job.
export const sourceItems = pgTable(
  'source_items',
  {
    sourceId: integer().notNull().references(() => sources.id, { onDelete: 'cascade' }),
    itemId: text().notNull(),
    seenAt: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.sourceId, t.itemId] })],
);
