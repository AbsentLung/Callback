CREATE TYPE "public"."source_kind" AS ENUM('careerPage', 'board');--> statement-breakpoint
ALTER TABLE "sources" ADD COLUMN "kind" "source_kind";--> statement-breakpoint
UPDATE "sources" SET "kind" = CASE WHEN "name" IN ('Greenhouse', 'Lever', 'Ashby') THEN 'careerPage'::source_kind ELSE 'board'::source_kind END;--> statement-breakpoint
ALTER TABLE "sources" ALTER COLUMN "kind" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "companies" ADD COLUMN "nameKey" text;--> statement-breakpoint
-- Same rule as companyNameKey() in packages/shared/src/companies.ts (a test checks they agree).
UPDATE "companies" SET "nameKey" = /* nameKey:start */coalesce(nullif(regexp_replace(trim(regexp_replace(replace(lower("name"), '&', ' and '), '[^[:alnum:]]+', ' ', 'g')), '(\s+(inc|incorporated|llc|ltd|limited|corp|corporation|co|gmbh|plc|ag|bv|sa))+$', ''), ''), lower(trim("name")))/* nameKey:end */;--> statement-breakpoint
-- Two existing companies with one key need a person to merge them; never merge silently.
DO $$
DECLARE clash text;
BEGIN
  SELECT string_agg("name", ', ') INTO clash FROM "companies"
  WHERE "nameKey" IN (SELECT "nameKey" FROM "companies" GROUP BY "nameKey" HAVING count(*) > 1);
  IF clash IS NOT NULL THEN
    RAISE EXCEPTION 'companies share a nameKey, merge them first: %', clash;
  END IF;
END $$;--> statement-breakpoint
ALTER TABLE "companies" ALTER COLUMN "nameKey" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "companies" ADD CONSTRAINT "companies_nameKey_unique" UNIQUE("nameKey");
