import { type AnyPgColumn, index, integer, pgTable, primaryKey, text } from 'drizzle-orm/pg-core';
import { locationKindEnum } from './enums.js';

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
  companySizeId: integer().references(() => companySizes.id),
  summary: text(),
});

export const locations = pgTable(
  'locations',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    name: text().notNull(),
    kind: locationKindEnum().notNull(),
    parentId: integer().references((): AnyPgColumn => locations.id),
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
