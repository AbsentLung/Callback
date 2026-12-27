CREATE TYPE "public"."employment_type" AS ENUM('fullTime', 'partTime', 'contract', 'intern', 'unknown');--> statement-breakpoint
CREATE TYPE "public"."job_level" AS ENUM('intern', 'junior', 'mid', 'senior', 'staff', 'principal', 'manager', 'director', 'executive', 'unknown');--> statement-breakpoint
CREATE TABLE "company_boards" (
	"companyId" integer NOT NULL,
	"sourceId" integer NOT NULL,
	"boardToken" text NOT NULL,
	CONSTRAINT "company_boards_sourceId_boardToken_pk" PRIMARY KEY("sourceId","boardToken")
);
--> statement-breakpoint
CREATE TABLE "user_watch_companies" (
	"userId" integer NOT NULL,
	"companyId" integer NOT NULL,
	CONSTRAINT "user_watch_companies_userId_companyId_pk" PRIMARY KEY("userId","companyId")
);
--> statement-breakpoint
DROP INDEX "jobs_companyId_index";--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "titleKey" text NOT NULL;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "employmentType" "employment_type" DEFAULT 'unknown' NOT NULL;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "level" "job_level" DEFAULT 'unknown' NOT NULL;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "minYears" integer;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "postedAt" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "pickedAt" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "company_boards" ADD CONSTRAINT "company_boards_companyId_companies_id_fk" FOREIGN KEY ("companyId") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_boards" ADD CONSTRAINT "company_boards_sourceId_sources_id_fk" FOREIGN KEY ("sourceId") REFERENCES "public"."sources"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_watch_companies" ADD CONSTRAINT "user_watch_companies_userId_users_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_watch_companies" ADD CONSTRAINT "user_watch_companies_companyId_companies_id_fk" FOREIGN KEY ("companyId") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "company_boards_companyId_index" ON "company_boards" USING btree ("companyId");--> statement-breakpoint
CREATE INDEX "user_watch_companies_companyId_index" ON "user_watch_companies" USING btree ("companyId");--> statement-breakpoint
CREATE INDEX "jobs_companyId_titleKey_index" ON "jobs" USING btree ("companyId","titleKey");