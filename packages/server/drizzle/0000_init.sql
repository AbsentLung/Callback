-- The answer bank search uses a trigram index on user_answers.question.
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE TYPE "public"."apply_mode" AS ENUM('A', 'B', 'C');--> statement-breakpoint
CREATE TYPE "public"."autopilot" AS ENUM('answeredOnly', 'confident');--> statement-breakpoint
CREATE TYPE "public"."degree" AS ENUM('highSchool', 'associate', 'bachelor', 'master', 'doctorate', 'other');--> statement-breakpoint
CREATE TYPE "public"."disability" AS ENUM('yes', 'no', 'declined');--> statement-breakpoint
CREATE TYPE "public"."gender" AS ENUM('male', 'female', 'nonBinary', 'declined');--> statement-breakpoint
CREATE TYPE "public"."handoff" AS ENUM('login', 'newQuestions', 'unsupported');--> statement-breakpoint
CREATE TYPE "public"."location_kind" AS ENUM('region', 'country', 'state', 'metro', 'city', 'borough', 'neighborhood');--> statement-breakpoint
CREATE TYPE "public"."match_state" AS ENUM('new', 'saved', 'skipped', 'applied');--> statement-breakpoint
CREATE TYPE "public"."plan" AS ENUM('owner', 'free');--> statement-breakpoint
CREATE TYPE "public"."race" AS ENUM('hispanicOrLatino', 'white', 'blackOrAfricanAmerican', 'asian', 'nativeHawaiianOrPacificIslander', 'americanIndianOrAlaskaNative', 'twoOrMore', 'declined');--> statement-breakpoint
CREATE TYPE "public"."veteran" AS ENUM('protectedVeteran', 'notVeteran', 'declined');--> statement-breakpoint
CREATE TYPE "public"."work_setup" AS ENUM('remote', 'hybrid', 'onsite', 'unknown');--> statement-breakpoint
CREATE TABLE "companies" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "companies_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"companySizeId" integer,
	"summary" text,
	CONSTRAINT "companies_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "company_sizes" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "company_sizes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"label" text NOT NULL,
	"minEmployees" integer NOT NULL,
	"maxEmployees" integer,
	CONSTRAINT "company_sizes_label_unique" UNIQUE("label")
);
--> statement-breakpoint
CREATE TABLE "location_ancestors" (
	"ancestorId" integer NOT NULL,
	"descendantId" integer NOT NULL,
	"depth" integer NOT NULL,
	CONSTRAINT "location_ancestors_ancestorId_descendantId_pk" PRIMARY KEY("ancestorId","descendantId")
);
--> statement-breakpoint
CREATE TABLE "locations" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "locations_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"kind" "location_kind" NOT NULL,
	"parentId" integer
);
--> statement-breakpoint
CREATE TABLE "markets" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "markets_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	CONSTRAINT "markets_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "skills" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "skills_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	CONSTRAINT "skills_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "sources" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "sources_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	CONSTRAINT "sources_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "user_answers" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "user_answers_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"userId" integer NOT NULL,
	"question" text NOT NULL,
	"answer" text NOT NULL,
	"approved" boolean DEFAULT false NOT NULL,
	"firstUsedAt" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "user_education" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "user_education_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"userId" integer NOT NULL,
	"school" text NOT NULL,
	"degree" "degree" NOT NULL,
	"fieldOfStudy" text,
	"startDate" date,
	"endDate" date,
	"gpa" numeric(3, 2)
);
--> statement-breakpoint
CREATE TABLE "user_questions" (
	"userId" integer PRIMARY KEY NOT NULL,
	"workAuthorized" boolean,
	"needsSponsorship" boolean,
	"desiredSalary" integer,
	"startDate" date,
	"noticeDays" integer,
	"willingToRelocate" boolean,
	"canCommute" boolean,
	"gender" "gender",
	"race" "race",
	"veteran" "veteran",
	"disability" "disability"
);
--> statement-breakpoint
CREATE TABLE "user_skills" (
	"userId" integer NOT NULL,
	"skillId" integer NOT NULL,
	"years" integer,
	CONSTRAINT "user_skills_userId_skillId_pk" PRIMARY KEY("userId","skillId")
);
--> statement-breakpoint
CREATE TABLE "user_work_history" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "user_work_history_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"userId" integer NOT NULL,
	"company" text NOT NULL,
	"title" text NOT NULL,
	"startDate" date NOT NULL,
	"endDate" date
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "users_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"email" text NOT NULL,
	"fullName" text NOT NULL,
	"phone" text,
	"homeLocationId" integer,
	"postalCode" text,
	"linkedinUrl" text,
	"githubUrl" text,
	"resumeKey" text,
	"plan" "plan" DEFAULT 'free' NOT NULL,
	"companyCapMax" integer DEFAULT 3 NOT NULL,
	"companyCapDays" integer DEFAULT 90 NOT NULL,
	"defaultMode" "apply_mode" DEFAULT 'A' NOT NULL,
	"autopilot" "autopilot" DEFAULT 'answeredOnly' NOT NULL,
	"skipCoverLetter" boolean DEFAULT true NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "search_profiles" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "search_profiles_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"userId" integer NOT NULL,
	"name" text NOT NULL,
	"salaryFloor" integer NOT NULL,
	"salaryCeiling" integer,
	"remoteOk" boolean DEFAULT true NOT NULL,
	"hybridOk" boolean DEFAULT true NOT NULL,
	"onsiteOk" boolean DEFAULT true NOT NULL,
	"fullTimeOk" boolean DEFAULT true NOT NULL,
	"partTimeOk" boolean DEFAULT false NOT NULL,
	"contractOk" boolean DEFAULT false NOT NULL,
	"internOk" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sp_exc_companies" (
	"searchProfileId" integer NOT NULL,
	"companyId" integer NOT NULL,
	CONSTRAINT "sp_exc_companies_searchProfileId_companyId_pk" PRIMARY KEY("searchProfileId","companyId")
);
--> statement-breakpoint
CREATE TABLE "sp_exc_company_sizes" (
	"searchProfileId" integer NOT NULL,
	"companySizeId" integer NOT NULL,
	CONSTRAINT "sp_exc_company_sizes_searchProfileId_companySizeId_pk" PRIMARY KEY("searchProfileId","companySizeId")
);
--> statement-breakpoint
CREATE TABLE "sp_exc_keywords" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "sp_exc_keywords_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"searchProfileId" integer NOT NULL,
	"keyword" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sp_exc_markets" (
	"searchProfileId" integer NOT NULL,
	"marketId" integer NOT NULL,
	CONSTRAINT "sp_exc_markets_searchProfileId_marketId_pk" PRIMARY KEY("searchProfileId","marketId")
);
--> statement-breakpoint
CREATE TABLE "sp_exc_skills" (
	"searchProfileId" integer NOT NULL,
	"skillId" integer NOT NULL,
	CONSTRAINT "sp_exc_skills_searchProfileId_skillId_pk" PRIMARY KEY("searchProfileId","skillId")
);
--> statement-breakpoint
CREATE TABLE "sp_exc_sources" (
	"searchProfileId" integer NOT NULL,
	"sourceId" integer NOT NULL,
	CONSTRAINT "sp_exc_sources_searchProfileId_sourceId_pk" PRIMARY KEY("searchProfileId","sourceId")
);
--> statement-breakpoint
CREATE TABLE "sp_job_titles" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "sp_job_titles_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"searchProfileId" integer NOT NULL,
	"title" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sp_locations" (
	"searchProfileId" integer NOT NULL,
	"locationId" integer NOT NULL,
	CONSTRAINT "sp_locations_searchProfileId_locationId_pk" PRIMARY KEY("searchProfileId","locationId")
);
--> statement-breakpoint
CREATE TABLE "application_answers" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "application_answers_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"applicationId" integer NOT NULL,
	"question" text NOT NULL,
	"answer" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "applications" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "applications_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"matchId" integer NOT NULL,
	"mode" "apply_mode" NOT NULL,
	"handoff" "handoff",
	"resumeKey" text NOT NULL,
	"coverLetterKey" text,
	"appliedAt" timestamp with time zone,
	"title" text NOT NULL,
	"companyName" text NOT NULL,
	"url" text NOT NULL,
	"workSetup" "work_setup" NOT NULL,
	"salaryMin" integer,
	"salaryMax" integer,
	"location" text,
	"summary" text
);
--> statement-breakpoint
CREATE TABLE "job_locations" (
	"jobId" integer NOT NULL,
	"locationId" integer NOT NULL,
	"remote" boolean DEFAULT false NOT NULL,
	CONSTRAINT "job_locations_jobId_locationId_pk" PRIMARY KEY("jobId","locationId")
);
--> statement-breakpoint
CREATE TABLE "jobs" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "jobs_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"companyId" integer NOT NULL,
	"sourceId" integer NOT NULL,
	"externalId" text NOT NULL,
	"url" text NOT NULL,
	"title" text NOT NULL,
	"summary" text,
	"workSetup" "work_setup" DEFAULT 'unknown' NOT NULL,
	"salaryMin" integer,
	"salaryMax" integer,
	"currency" text,
	"firstSeen" timestamp with time zone DEFAULT now() NOT NULL,
	"lastSeen" timestamp with time zone DEFAULT now() NOT NULL,
	"closedAt" timestamp with time zone,
	"duplicateOf" integer,
	"raw" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "matches" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "matches_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"searchProfileId" integer NOT NULL,
	"jobId" integer NOT NULL,
	"score" real NOT NULL,
	"fitNote" text,
	"vote" smallint,
	"state" "match_state" DEFAULT 'new' NOT NULL,
	CONSTRAINT "matches_vote_check" CHECK ("matches"."vote" in (-1, 1))
);
--> statement-breakpoint
ALTER TABLE "companies" ADD CONSTRAINT "companies_companySizeId_company_sizes_id_fk" FOREIGN KEY ("companySizeId") REFERENCES "public"."company_sizes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "location_ancestors" ADD CONSTRAINT "location_ancestors_ancestorId_locations_id_fk" FOREIGN KEY ("ancestorId") REFERENCES "public"."locations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "location_ancestors" ADD CONSTRAINT "location_ancestors_descendantId_locations_id_fk" FOREIGN KEY ("descendantId") REFERENCES "public"."locations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "locations" ADD CONSTRAINT "locations_parentId_locations_id_fk" FOREIGN KEY ("parentId") REFERENCES "public"."locations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_answers" ADD CONSTRAINT "user_answers_userId_users_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_education" ADD CONSTRAINT "user_education_userId_users_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_questions" ADD CONSTRAINT "user_questions_userId_users_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_skills" ADD CONSTRAINT "user_skills_userId_users_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_skills" ADD CONSTRAINT "user_skills_skillId_skills_id_fk" FOREIGN KEY ("skillId") REFERENCES "public"."skills"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_work_history" ADD CONSTRAINT "user_work_history_userId_users_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_homeLocationId_locations_id_fk" FOREIGN KEY ("homeLocationId") REFERENCES "public"."locations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "search_profiles" ADD CONSTRAINT "search_profiles_userId_users_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sp_exc_companies" ADD CONSTRAINT "sp_exc_companies_searchProfileId_search_profiles_id_fk" FOREIGN KEY ("searchProfileId") REFERENCES "public"."search_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sp_exc_companies" ADD CONSTRAINT "sp_exc_companies_companyId_companies_id_fk" FOREIGN KEY ("companyId") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sp_exc_company_sizes" ADD CONSTRAINT "sp_exc_company_sizes_searchProfileId_search_profiles_id_fk" FOREIGN KEY ("searchProfileId") REFERENCES "public"."search_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sp_exc_company_sizes" ADD CONSTRAINT "sp_exc_company_sizes_companySizeId_company_sizes_id_fk" FOREIGN KEY ("companySizeId") REFERENCES "public"."company_sizes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sp_exc_keywords" ADD CONSTRAINT "sp_exc_keywords_searchProfileId_search_profiles_id_fk" FOREIGN KEY ("searchProfileId") REFERENCES "public"."search_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sp_exc_markets" ADD CONSTRAINT "sp_exc_markets_searchProfileId_search_profiles_id_fk" FOREIGN KEY ("searchProfileId") REFERENCES "public"."search_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sp_exc_markets" ADD CONSTRAINT "sp_exc_markets_marketId_markets_id_fk" FOREIGN KEY ("marketId") REFERENCES "public"."markets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sp_exc_skills" ADD CONSTRAINT "sp_exc_skills_searchProfileId_search_profiles_id_fk" FOREIGN KEY ("searchProfileId") REFERENCES "public"."search_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sp_exc_skills" ADD CONSTRAINT "sp_exc_skills_skillId_skills_id_fk" FOREIGN KEY ("skillId") REFERENCES "public"."skills"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sp_exc_sources" ADD CONSTRAINT "sp_exc_sources_searchProfileId_search_profiles_id_fk" FOREIGN KEY ("searchProfileId") REFERENCES "public"."search_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sp_exc_sources" ADD CONSTRAINT "sp_exc_sources_sourceId_sources_id_fk" FOREIGN KEY ("sourceId") REFERENCES "public"."sources"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sp_job_titles" ADD CONSTRAINT "sp_job_titles_searchProfileId_search_profiles_id_fk" FOREIGN KEY ("searchProfileId") REFERENCES "public"."search_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sp_locations" ADD CONSTRAINT "sp_locations_searchProfileId_search_profiles_id_fk" FOREIGN KEY ("searchProfileId") REFERENCES "public"."search_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sp_locations" ADD CONSTRAINT "sp_locations_locationId_locations_id_fk" FOREIGN KEY ("locationId") REFERENCES "public"."locations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_answers" ADD CONSTRAINT "application_answers_applicationId_applications_id_fk" FOREIGN KEY ("applicationId") REFERENCES "public"."applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_matchId_matches_id_fk" FOREIGN KEY ("matchId") REFERENCES "public"."matches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_locations" ADD CONSTRAINT "job_locations_jobId_jobs_id_fk" FOREIGN KEY ("jobId") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_locations" ADD CONSTRAINT "job_locations_locationId_locations_id_fk" FOREIGN KEY ("locationId") REFERENCES "public"."locations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_companyId_companies_id_fk" FOREIGN KEY ("companyId") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_sourceId_sources_id_fk" FOREIGN KEY ("sourceId") REFERENCES "public"."sources"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_duplicateOf_jobs_id_fk" FOREIGN KEY ("duplicateOf") REFERENCES "public"."jobs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_searchProfileId_search_profiles_id_fk" FOREIGN KEY ("searchProfileId") REFERENCES "public"."search_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_jobId_jobs_id_fk" FOREIGN KEY ("jobId") REFERENCES "public"."jobs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "location_ancestors_descendantId_index" ON "location_ancestors" USING btree ("descendantId");--> statement-breakpoint
CREATE INDEX "locations_parentId_index" ON "locations" USING btree ("parentId");--> statement-breakpoint
CREATE INDEX "user_answers_userId_index" ON "user_answers" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "user_answers_question_trgm_idx" ON "user_answers" USING gin ("question" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "applications_matchId_index" ON "applications" USING btree ("matchId");--> statement-breakpoint
CREATE INDEX "applications_appliedAt_index" ON "applications" USING btree ("appliedAt");--> statement-breakpoint
CREATE INDEX "job_locations_locationId_index" ON "job_locations" USING btree ("locationId");--> statement-breakpoint
CREATE UNIQUE INDEX "jobs_sourceId_externalId_index" ON "jobs" USING btree ("sourceId","externalId");--> statement-breakpoint
CREATE INDEX "jobs_companyId_index" ON "jobs" USING btree ("companyId");--> statement-breakpoint
CREATE INDEX "jobs_lastSeen_index" ON "jobs" USING btree ("lastSeen");--> statement-breakpoint
CREATE UNIQUE INDEX "matches_searchProfileId_jobId_index" ON "matches" USING btree ("searchProfileId","jobId");--> statement-breakpoint
CREATE INDEX "matches_jobId_index" ON "matches" USING btree ("jobId");--> statement-breakpoint
CREATE INDEX "matches_searchProfileId_state_score_index" ON "matches" USING btree ("searchProfileId","state","score");