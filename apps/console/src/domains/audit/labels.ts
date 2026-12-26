import type { AuditAction, AuditActorType } from "@watchpost/contract"
import type { TFunction } from "i18next"

const actionLabels: Record<AuditAction, (t: TFunction<"settings">) => string> = {
  "organization.create": (t: TFunction<"settings">) => t("audit.actions.organizationCreate"),
  "organization.edit": (t: TFunction<"settings">) => t("audit.actions.organizationEdit"),
  "organization.delete": (t: TFunction<"settings">) => t("audit.actions.organizationDelete"),
  "member.invite": (t: TFunction<"settings">) => t("audit.actions.memberInvite"),
  "member.add": (t: TFunction<"settings">) => t("audit.actions.memberAdd"),
  "member.edit": (t: TFunction<"settings">) => t("audit.actions.memberEdit"),
  "member.remove": (t: TFunction<"settings">) => t("audit.actions.memberRemove"),
  "invitation.cancel": (t: TFunction<"settings">) => t("audit.actions.invitationCancel"),
  "invitation.reject": (t: TFunction<"settings">) => t("audit.actions.invitationReject"),
  "team.create": (t: TFunction<"settings">) => t("audit.actions.teamCreate"),
  "team.edit": (t: TFunction<"settings">) => t("audit.actions.teamEdit"),
  "team.delete": (t: TFunction<"settings">) => t("audit.actions.teamDelete"),
  "teamMember.add": (t: TFunction<"settings">) => t("audit.actions.teamMemberAdd"),
  "teamMember.remove": (t: TFunction<"settings">) => t("audit.actions.teamMemberRemove"),
  "project.create": (t: TFunction<"settings">) => t("audit.actions.projectCreate"),
  "project.edit": (t: TFunction<"settings">) => t("audit.actions.projectEdit"),
  "project.delete": (t: TFunction<"settings">) => t("audit.actions.projectDelete"),
  "project.config.edit": (t: TFunction<"settings">) => t("audit.actions.projectConfigEdit"),
  "projectKey.create": (t: TFunction<"settings">) => t("audit.actions.projectKeyCreate"),
  "projectKey.edit": (t: TFunction<"settings">) => t("audit.actions.projectKeyEdit"),
  "projectKey.delete": (t: TFunction<"settings">) => t("audit.actions.projectKeyDelete"),
  "alertRule.create": (t: TFunction<"settings">) => t("audit.actions.alertRuleCreate"),
  "alertRule.edit": (t: TFunction<"settings">) => t("audit.actions.alertRuleEdit"),
  "alertRule.delete": (t: TFunction<"settings">) => t("audit.actions.alertRuleDelete"),
  "cronMonitor.create": (t: TFunction<"settings">) => t("audit.actions.cronMonitorCreate"),
  "cronMonitor.edit": (t: TFunction<"settings">) => t("audit.actions.cronMonitorEdit"),
  "cronMonitor.delete": (t: TFunction<"settings">) => t("audit.actions.cronMonitorDelete"),
  "cronMonitor.mute": (t: TFunction<"settings">) => t("audit.actions.cronMonitorMute"),
  "uptimeMonitor.create": (t: TFunction<"settings">) => t("audit.actions.uptimeMonitorCreate"),
  "uptimeMonitor.edit": (t: TFunction<"settings">) => t("audit.actions.uptimeMonitorEdit"),
  "uptimeMonitor.delete": (t: TFunction<"settings">) => t("audit.actions.uptimeMonitorDelete"),
}

export function auditActionLabel(t: TFunction<"settings">, action: AuditAction): string {
  return actionLabels[action](t)
}

export function auditActorLabel(
  t: TFunction<"settings">,
  type: AuditActorType,
  label: string,
): string {
  switch (type) {
    case "user":
      return label
    case "token":
      return t("audit.actor.token", { name: label })
    case "system":
      return t("audit.actor.system")
    default:
      return type satisfies never
  }
}
