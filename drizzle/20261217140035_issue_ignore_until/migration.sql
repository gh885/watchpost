ALTER TABLE "issues" ADD COLUMN "ignore_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "ignore_count" integer;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "ignore_window" integer;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "ignore_user_count" integer;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "ignore_user_window" integer;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "ignore_state" jsonb;--> statement-breakpoint
CREATE INDEX "issues_ignore_until_idx" ON "issues" ("ignore_until") WHERE "ignore_until" is not null;--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_ignore_check" CHECK (("ignore_count" is null or "ignore_count" > 0)
        and ("ignore_window" is null or "ignore_window" > 0)
        and ("ignore_user_count" is null or "ignore_user_count" > 0)
        and ("ignore_user_window" is null or "ignore_user_window" > 0));