CREATE TABLE "auth_token_project" (
	"token_id" uuid,
	"project_id" text,
	CONSTRAINT "auth_token_project_pkey" PRIMARY KEY("token_id","project_id")
);
--> statement-breakpoint
CREATE TABLE "auth_token" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"user_id" uuid,
	"organization_id" uuid,
	"name" text NOT NULL,
	"token_hash" text NOT NULL UNIQUE,
	"scopes" text[] NOT NULL,
	"expires_at" timestamp with time zone,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "auth_token_subject_check" CHECK (("user_id" is null) <> ("organization_id" is null))
);
--> statement-breakpoint
CREATE INDEX "auth_token_project_project_id_idx" ON "auth_token_project" ("project_id");--> statement-breakpoint
CREATE INDEX "auth_token_user_id_idx" ON "auth_token" ("user_id");--> statement-breakpoint
CREATE INDEX "auth_token_organization_id_idx" ON "auth_token" ("organization_id");--> statement-breakpoint
ALTER TABLE "auth_token_project" ADD CONSTRAINT "auth_token_project_token_id_auth_token_id_fkey" FOREIGN KEY ("token_id") REFERENCES "auth_token"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "auth_token" ADD CONSTRAINT "auth_token_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "auth_token" ADD CONSTRAINT "auth_token_organization_id_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE;