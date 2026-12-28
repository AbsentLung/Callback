CREATE TYPE "public"."apply_step" AS ENUM('opening', 'reading', 'drafting', 'waitingForYou', 'submitting');--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "step" "apply_step";--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "stepMessage" text;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "stepAt" timestamp with time zone;