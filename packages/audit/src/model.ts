import { OrganizationIdSchema } from "@watchpost/projects"
import { Schema } from "effect"

export const AUDIT_ACTOR_TYPE_VALUES = ["user", "token", "system"] as const
export const AuditActorTypeSchema = Schema.Literals(AUDIT_ACTOR_TYPE_VALUES)
export type AuditActorType = typeof AuditActorTypeSchema.Type

export const AUDIT_ACTION_VALUES = [
  "organization.create",
  "organization.edit",
  "organization.delete",
  "member.invite",
  "member.add",
  "member.edit",
  "member.remove",
  "invitation.cancel",
  "invitation.reject",
  "team.create",
  "team.edit",
  "team.delete",
  "teamMember.add",
  "teamMember.remove",
  "project.create",
  "project.edit",
  "project.delete",
  "project.config.edit",
  "projectKey.create",
  "projectKey.edit",
  "projectKey.delete",
  "alertRule.create",
  "alertRule.edit",
  "alertRule.delete",
  "cronMonitor.create",
  "cronMonitor.edit",
  "cronMonitor.delete",
  "cronMonitor.mute",
  "uptimeMonitor.create",
  "uptimeMonitor.edit",
  "uptimeMonitor.delete",
] as const
export const AuditActionSchema = Schema.Literals(AUDIT_ACTION_VALUES)
export type AuditAction = typeof AuditActionSchema.Type

export const AUDIT_TARGET_TYPE_VALUES = [
  "organization",
  "member",
  "team",
  "project",
  "projectKey",
  "alertRule",
  "cronMonitor",
  "uptimeMonitor",
] as const
export const AuditTargetTypeSchema = Schema.Literals(AUDIT_TARGET_TYPE_VALUES)
export type AuditTargetType = typeof AuditTargetTypeSchema.Type

const optionalString = Schema.OptionFromNullOr(Schema.String)

export const AuditLogEntrySchema = Schema.Struct({
  id: Schema.String.check(Schema.isUUID()),
  organizationId: OrganizationIdSchema,
  actorType: AuditActorTypeSchema,
  actorId: optionalString,
  actorLabel: Schema.String,
  action: AuditActionSchema,
  targetType: Schema.OptionFromNullOr(AuditTargetTypeSchema),
  targetId: optionalString,
  targetLabel: optionalString,
  occurredAt: Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 253402300799 })),
}).annotate({
  identifier: "AuditLogEntry",
  title: "审计日志条目",
  description: "组织内的管理操作审计记录",
})
export type AuditLogEntry = typeof AuditLogEntrySchema.Type

export const AuditRecordInputSchema = Schema.Struct({
  organizationId: OrganizationIdSchema,
  actorType: AuditActorTypeSchema,
  actorId: optionalString,
  actorLabel: Schema.String,
  action: AuditActionSchema,
  targetType: Schema.OptionFromNullOr(AuditTargetTypeSchema),
  targetId: optionalString,
  targetLabel: optionalString,
}).annotate({
  identifier: "AuditRecordInput",
  title: "审计记录输入",
  description: "写入审计日志的操作信息",
})
export type AuditRecordInput = typeof AuditRecordInputSchema.Type
