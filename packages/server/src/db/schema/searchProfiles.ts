import { boolean, integer, pgTable, primaryKey, text } from 'drizzle-orm/pg-core';
import { companies, companySizes, locations, markets, skills, sources } from './picklists.js';
import { users } from './users.js';

export const searchProfiles = pgTable('search_profiles', {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  userId: integer().notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  salaryFloor: integer().notNull(),
  salaryCeiling: integer(),
  remoteOk: boolean().notNull().default(true),
  hybridOk: boolean().notNull().default(true),
  onsiteOk: boolean().notNull().default(true),
  fullTimeOk: boolean().notNull().default(true),
  partTimeOk: boolean().notNull().default(false),
  contractOk: boolean().notNull().default(false),
  internOk: boolean().notNull().default(false),
});

const searchProfileId = () => integer().notNull().references(() => searchProfiles.id, { onDelete: 'cascade' });

export const spJobTitles = pgTable('sp_job_titles', {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  searchProfileId: searchProfileId(),
  title: text().notNull(),
});

export const spExcKeywords = pgTable('sp_exc_keywords', {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  searchProfileId: searchProfileId(),
  keyword: text().notNull(),
});

export const spLocations = pgTable(
  'sp_locations',
  { searchProfileId: searchProfileId(), locationId: integer().notNull().references(() => locations.id) },
  (t) => [primaryKey({ columns: [t.searchProfileId, t.locationId] })],
);

export const spExcCompanies = pgTable(
  'sp_exc_companies',
  { searchProfileId: searchProfileId(), companyId: integer().notNull().references(() => companies.id) },
  (t) => [primaryKey({ columns: [t.searchProfileId, t.companyId] })],
);

export const spExcSkills = pgTable(
  'sp_exc_skills',
  { searchProfileId: searchProfileId(), skillId: integer().notNull().references(() => skills.id) },
  (t) => [primaryKey({ columns: [t.searchProfileId, t.skillId] })],
);

export const spExcMarkets = pgTable(
  'sp_exc_markets',
  { searchProfileId: searchProfileId(), marketId: integer().notNull().references(() => markets.id) },
  (t) => [primaryKey({ columns: [t.searchProfileId, t.marketId] })],
);

export const spExcCompanySizes = pgTable(
  'sp_exc_company_sizes',
  { searchProfileId: searchProfileId(), companySizeId: integer().notNull().references(() => companySizes.id) },
  (t) => [primaryKey({ columns: [t.searchProfileId, t.companySizeId] })],
);

export const spExcSources = pgTable(
  'sp_exc_sources',
  { searchProfileId: searchProfileId(), sourceId: integer().notNull().references(() => sources.id) },
  (t) => [primaryKey({ columns: [t.searchProfileId, t.sourceId] })],
);
