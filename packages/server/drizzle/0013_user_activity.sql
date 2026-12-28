CREATE TYPE "public"."activity_kind" AS ENUM('fetchRun', 'rescore', 'dailyPick', 'skipped', 'applyStep', 'applyEnded');--> statement-breakpoint
CREATE TABLE "user_activity" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "user_activity_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"userId" integer NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"kind" "activity_kind" NOT NULL,
	"message" text NOT NULL,
	"count" integer,
	"step" "apply_step",
	"handoff" "handoff",
	"applicationId" integer,
	"searchProfileId" integer,
	"jobId" integer,
	"sourceId" integer
);
--> statement-breakpoint
ALTER TABLE "user_activity" ADD CONSTRAINT "user_activity_userId_users_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_activity" ADD CONSTRAINT "user_activity_applicationId_applications_id_fk" FOREIGN KEY ("applicationId") REFERENCES "public"."applications"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_activity" ADD CONSTRAINT "user_activity_searchProfileId_search_profiles_id_fk" FOREIGN KEY ("searchProfileId") REFERENCES "public"."search_profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_activity" ADD CONSTRAINT "user_activity_jobId_jobs_id_fk" FOREIGN KEY ("jobId") REFERENCES "public"."jobs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_activity" ADD CONSTRAINT "user_activity_sourceId_sources_id_fk" FOREIGN KEY ("sourceId") REFERENCES "public"."sources"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_activity_userId_id_index" ON "user_activity" USING btree ("userId","id");--> statement-breakpoint
CREATE INDEX "user_activity_userId_kind_id_index" ON "user_activity" USING btree ("userId","kind","id");