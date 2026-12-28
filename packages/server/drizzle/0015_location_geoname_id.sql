ALTER TABLE "locations" ADD COLUMN "geonameId" integer;--> statement-breakpoint
ALTER TABLE "locations" ADD CONSTRAINT "locations_geonameId_unique" UNIQUE("geonameId");