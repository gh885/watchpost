import {
  AlertActionSchema,
  DeliveryStateSchema,
  sanitizeEmailSubject,
  stripTrailingSlashes,
} from "@watchpost/alerts"
import { TimestampSchema } from "@watchpost/events/interfaces"
import { ProjectIdSchema } from "@watchpost/projects"
import { Schema } from "effect"

import {
  CheckInStatusSchema,
  CronCheckInIdSchema,
  CronIncidentIdSchema,
  CronMonitorIdSchema,
  MonitorKindSchema,
  type CheckInStatus,
} from "../crons/model.ts"

export const MONITOR_NOTIFICATION_PAYLOAD_VERSION = 1

export const MONITOR_NOTIFICATION_EVENT_VALUES = ["incident_opened", "incident_resolved"] as const
export const MonitorNotificationEventSchema = Schema.Literals(MONITOR_NOTIFICATION_EVENT_VALUES)
export type MonitorNotificationEvent = typeof MonitorNotificationEventSchema.Type

export const MonitorNotificationPayloadSchema = Schema.Struct({
  version: Schema.Literal(MONITOR_NOTIFICATION_PAYLOAD_VERSION),
  kind: MonitorKindSchema,
  event: MonitorNotificationEventSchema,
  monitor: Schema.Struct({
    id: CronMonitorIdSchema,
    slug: Schema.String,
    name: Schema.String,
  }),
  project_id: ProjectIdSchema,
  environment: Schema.String,
  incident_id: CronIncidentIdSchema,
  checkin_id: CronCheckInIdSchema,
  checkin_status: CheckInStatusSchema,
  expected_time: Schema.optionalKey(TimestampSchema),
  duration_ms: Schema.optionalKey(Schema.Int),
  fired_at: TimestampSchema,
})
export type MonitorNotificationPayload = typeof MonitorNotificationPayloadSchema.Type

export const MonitorDeliveryRecordSchema = Schema.Struct({
  id: Schema.String,
  projectId: ProjectIdSchema,
  monitorKind: MonitorKindSchema,
  monitorId: CronMonitorIdSchema,
  incidentId: CronIncidentIdSchema,
  event: MonitorNotificationEventSchema,
  target: AlertActionSchema,
  state: DeliveryStateSchema,
  attempts: Schema.Int,
  lastError: Schema.OptionFromNullOr(Schema.String),
  availableAt: TimestampSchema,
  createdAt: TimestampSchema,
  deliveredAt: Schema.OptionFromNullOr(TimestampSchema),
})
export type MonitorDeliveryRecord = typeof MonitorDeliveryRecordSchema.Type

const describeCheckInStatus = (status: CheckInStatus): string => {
  switch (status) {
    case "ok":
      return "成功"
    case "error":
      return "执行失败"
    case "missed":
      return "漏签（未按计划上报）"
    case "timeout":
      return "执行超时"
    case "in_progress":
      return "执行中"
    default:
      return status satisfies never
  }
}

export type FormattedMonitorEmail = {
  readonly subject: string
  readonly text: string
}

export const formatMonitorEmail = (
  payload: MonitorNotificationPayload,
  options?: { readonly consoleUrl?: string },
): FormattedMonitorEmail => {
  const isRecovery = payload.event === "incident_resolved"
  const eventLabel = isRecovery ? "已恢复" : "触发故障"
  const statusText = describeCheckInStatus(payload.checkin_status)
  const subject = sanitizeEmailSubject(
    `[Watchpost Cron][${payload.environment}] ${payload.monitor.name} ${eventLabel}`,
  )
  const firedAtIso = new Date(payload.fired_at * 1000).toISOString()
  const baseUrl = options?.consoleUrl === undefined ? "" : stripTrailingSlashes(options.consoleUrl)
  const monitorLink =
    baseUrl === ""
      ? undefined
      : `${baseUrl}/monitors/${payload.monitor.id}?projectId=${encodeURIComponent(payload.project_id)}`

  const lines = [
    isRecovery ? "Watchpost 定时任务监控已恢复" : "Watchpost 定时任务监控告警",
    "",
    `监控名称: ${payload.monitor.name} (${payload.monitor.slug})`,
    `项目: ${payload.project_id}`,
    `环境: ${payload.environment}`,
    `状态: ${statusText}`,
    ...(payload.duration_ms === undefined ? [] : [`耗时: ${payload.duration_ms} ms`]),
    ...(payload.expected_time === undefined
      ? []
      : [`预期执行时间: ${new Date(payload.expected_time * 1000).toISOString()}`]),
    `时间: ${firedAtIso}`,
    ...(monitorLink === undefined ? [] : ["", `查看详情: ${monitorLink}`]),
  ]

  return { subject, text: lines.join("\n") }
}
