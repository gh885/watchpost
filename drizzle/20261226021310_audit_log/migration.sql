CREATE TABLE "audit_log_entry" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"organization_id" uuid NOT NULL,
	"actor_type" text NOT NULL,
	"actor_id" text,
	"actor_label" text NOT NULL,
	"action" text NOT NULL,
	"target_type" text,
	"target_id" text,
	"target_label" text,
	"occurred_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	CONSTRAINT "audit_log_entry_actor_type_check" CHECK ("actor_type" in ('user', 'token', 'system')),
	CONSTRAINT "audit_log_entry_action_check" CHECK ("action" in ('organization.create', 'organization.edit', 'organization.delete', 'member.invite', 'member.add', 'member.edit', 'member.remove', 'invitation.cancel', 'invitation.reject', 'team.create', 'team.edit', 'team.delete', 'teamMember.add', 'teamMember.remove', 'project.create', 'project.edit', 'project.delete', 'project.config.edit', 'projectKey.create', 'projectKey.edit', 'projectKey.delete', 'alertRule.create', 'alertRule.edit', 'alertRule.delete', 'cronMonitor.create', 'cronMonitor.edit', 'cronMonitor.delete', 'cronMonitor.mute', 'uptimeMonitor.create', 'uptimeMonitor.edit', 'uptimeMonitor.delete')),
	CONSTRAINT "audit_log_entry_target_type_check" CHECK ("target_type" in ('organization', 'member', 'team', 'project', 'projectKey', 'alertRule', 'cronMonitor', 'uptimeMonitor'))
);
--> statement-breakpoint
CREATE INDEX "audit_log_entry_organization_occurred_idx" ON "audit_log_entry" ("organization_id","occurred_at" DESC NULLS LAST,"id" DESC NULLS LAST);