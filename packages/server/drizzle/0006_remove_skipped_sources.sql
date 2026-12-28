-- HiringCafe, LinkedIn and Indeed are off until there's an API or permission (fetch/sources/*.ts).
-- Jobs are never deleted here: if any came from these sources, stop and let a person decide.
DO $$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM "jobs" j JOIN "sources" s ON s."id" = j."sourceId"
  WHERE s."name" IN ('HiringCafe', 'LinkedIn', 'Indeed');
  IF n > 0 THEN
    RAISE EXCEPTION '% jobs come from HiringCafe, LinkedIn or Indeed; decide what to do with them before this migration', n;
  END IF;
END $$;--> statement-breakpoint
DELETE FROM "company_boards" WHERE "sourceId" IN (SELECT "id" FROM "sources" WHERE "name" IN ('HiringCafe', 'LinkedIn', 'Indeed'));--> statement-breakpoint
DELETE FROM "sp_exc_sources" WHERE "sourceId" IN (SELECT "id" FROM "sources" WHERE "name" IN ('HiringCafe', 'LinkedIn', 'Indeed'));--> statement-breakpoint
DELETE FROM "sources" WHERE "name" IN ('HiringCafe', 'LinkedIn', 'Indeed');
