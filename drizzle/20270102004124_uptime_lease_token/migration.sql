ALTER TABLE "uptime_monitors" ADD COLUMN "lease_token" uuid;--> statement-breakpoint
UPDATE "uptime_monitors" SET "lease_until" = NULL WHERE "lease_until" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "uptime_monitors" ADD CONSTRAINT "uptime_monitors_lease_check" CHECK (("lease_token" is null) = ("lease_until" is null) and ("lease_token" is null or "status" = 'active'));