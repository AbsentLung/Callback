ALTER TABLE "users" ADD COLUMN "resumeName" text;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "resumeName" text;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "endedAt" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "cancelledAt" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "error" text;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "dismissedAt" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_applied_ended_check" CHECK ("applications"."appliedAt" IS NULL OR "applications"."endedAt" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_cancelled_ended_check" CHECK ("applications"."cancelledAt" IS NULL OR "applications"."endedAt" IS NOT NULL);