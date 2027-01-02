import { buildConsoleUrl, deliveryRecordBaseFields, sanitizeEmailSubject } from "@watchpost/alerts"
import { TimestampSchema } from "@watchpost/events"
import { ProjectIdSchema } from "@watchpost/wire"
import { Option, Schema } from "effect"

import {
  CheckInStatusSchema,
  CronCheckInIdSchema,
  CronIncidentIdSchema,
  CronMonitorIdSchema,
  type CheckInStatus,
} from "../crons/model.ts"
import { MonitorKindSchema } from "../model.ts"
import {
  UptimeCheckIdSchema,
  UptimeCheckStatusSchema,
  UptimeFailureReasonSchema,
  UptimeHttpMethodSchema,
  UptimeIncidentIdSchema,
  UptimeMonitorIdSchema,
  type UptimeFailureReason,
} from "../uptime/model.ts"

export const MONITOR_NOTIFICATION_PAYLOAD_VERSION = 1

export const MONITOR_NOTIFICATION_EVENT_VALUES = ["incident_opened", "incident_resolved"] as const
export const MonitorNotificationEventSchema = Schema.Literals(MONITOR_NOTIFICATION_EVENT_VALUES)
export type MonitorNotificationEvent = typeof MonitorNotificationEventSchema.Type

const CronMonitorNotificationPayloadSchema = Schema.Struct({
  version: Schema.Literal(MONITOR_NOTIFICATION_PAYLOAD_VERSION),
  kind: Schema.Literal("cron"),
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
  expected_time: Schema.OptionFromOptionalKey(TimestampSchema),
  duration_ms: Schema.OptionFromOptionalKey(Schema.Int),
  fired_at: TimestampSchema,
})

const UptimeMonitorNotificationPayloadSchema = Schema.Struct({
  version: Schema.Literal(MONITOR_NOTIFICATION_PAYLOAD_VERSION),
  kind: Schema.Literal("uptime"),
  event: MonitorNotificationEventSchema,
  monitor: Schema.Struct({
    id: UptimeMonitorIdSchema,
    name: Schema.String,
    url: Schema.String,
    method: UptimeHttpMethodSchema,
  }),
  project_id: ProjectIdSchema,
  environment: Schema.String,
  incident_id: UptimeIncidentIdSchema,
  check_id: UptimeCheckIdSchema,
  check_status: UptimeCheckStatusSchema,
  reason: Schema.OptionFromOptionalKey(UptimeFailureReasonSchema),
  http_status_code: Schema.OptionFromOptionalKey(Schema.Int),
  duration_ms: Schema.Int,
  error_message: Schema.OptionFromOptionalKey(Schema.String),
  fired_at: TimestampSchema,
})

export const MonitorNotificationPayloadSchema = Schema.Union([
  CronMonitorNotificationPayloadSchema,
  UptimeMonitorNotificationPayloadSchema,
])
  .annotate({
    identifier: "MonitorNotificationPayload",
    title: "监控通知载荷",
    description: "定时任务或拨测监控的通知载荷",
  })
  .pipe(Schema.toTaggedUnion("kind"))
export type MonitorNotificationPayload = typeof MonitorNotificationPayloadSchema.Type

const MonitorUuidSchema = Schema.String.check(Schema.isUUID())

export const MonitorDeliveryRecordIdSchema = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand("MonitorDeliveryRecordId"),
)
export type MonitorDeliveryRecordId = typeof MonitorDeliveryRecordIdSchema.Type

export const MonitorDeliveryRecordSchema = Schema.Struct({
  id: MonitorDeliveryRecordIdSchema,
  projectId: ProjectIdSchema,
  monitorKind: MonitorKindSchema,
  monitorId: MonitorUuidSchema,
  incidentId: MonitorUuidSchema,
  event: MonitorNotificationEventSchema,
  ...deliveryRecordBaseFields,
}).annotate({
  identifier: "MonitorDeliveryRecord",
  title: "监控通知投递记录",
  description: "监控通知的投递状态与重试信息",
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

const describeUptimeFailureReason = (reason: UptimeFailureReason): string => {
  switch (reason) {
    case "timeout":
      return "请求超时"
    case "dns_error":
      return "DNS 解析失败"
    case "connection_error":
      return "网络连接失败"
    case "tls_error":
      return "TLS/证书校验失败"
    case "ssrf_blocked":
      return "目标地址被安全策略拦截"
    case "redirect_limit":
      return "重定向次数超限"
    case "status_mismatch":
      return "HTTP 状态码不符合预期"
    case "body_mismatch":
      return "响应正文未包含预期文本"
    case "unknown":
      return "未知异常"
    default:
      return reason satisfies never
  }
}

export type FormattedMonitorEmail = {
  readonly subject: string
  readonly text: string
}

const formatCronEmail = (
  payload: typeof CronMonitorNotificationPayloadSchema.Type,
  options?: { readonly consoleUrl?: string },
): FormattedMonitorEmail => {
  const isRecovery = payload.event === "incident_resolved"
  const eventLabel = isRecovery ? "已恢复" : "触发故障"
  const subject = sanitizeEmailSubject(
    `[Watchpost Cron][${payload.environment}] ${payload.monitor.name} ${eventLabel}`,
  )
  const firedAtIso = new Date(payload.fired_at * 1000).toISOString()
  const monitorLink = buildConsoleUrl(
    options?.consoleUrl,
    `monitors/${encodeURIComponent(payload.monitor.id)}`,
    { projectId: payload.project_id },
  )

  const lines = [
    isRecovery ? "Watchpost 定时任务监控已恢复" : "Watchpost 定时任务监控告警",
    "",
    `监控名称: ${payload.monitor.name} (${payload.monitor.slug})`,
    `项目: ${payload.project_id}`,
    `环境: ${payload.environment}`,
    `状态: ${describeCheckInStatus(payload.checkin_status)}`,
  ]
  if (Option.isSome(payload.duration_ms)) lines.push(`耗时: ${payload.duration_ms.value} ms`)
  if (Option.isSome(payload.expected_time)) {
    lines.push(`预期执行时间: ${new Date(payload.expected_time.value * 1000).toISOString()}`)
  }
  lines.push(`时间: ${firedAtIso}`)
  if (monitorLink !== undefined) lines.push("", `查看详情: ${monitorLink}`)

  return { subject, text: lines.join("\n") }
}

const formatUptimeEmail = (
  payload: typeof UptimeMonitorNotificationPayloadSchema.Type,
  options?: { readonly consoleUrl?: string },
): FormattedMonitorEmail => {
  const isRecovery = payload.event === "incident_resolved"
  const eventLabel = isRecovery ? "已恢复" : "触发故障"
  const subject = sanitizeEmailSubject(
    `[Watchpost Uptime][${payload.environment}] ${payload.monitor.name} ${eventLabel}`,
  )
  const firedAtIso = new Date(payload.fired_at * 1000).toISOString()
  const monitorLink = buildConsoleUrl(
    options?.consoleUrl,
    `monitors/uptime/${encodeURIComponent(payload.monitor.id)}`,
    { projectId: payload.project_id },
  )

  const lines = [
    isRecovery ? "Watchpost HTTP 拨测监控已恢复" : "Watchpost HTTP 拨测监控告警",
    "",
    `监控名称: ${payload.monitor.name}`,
    `目标地址: ${payload.monitor.method} ${payload.monitor.url}`,
    `项目: ${payload.project_id}`,
    `环境: ${payload.environment}`,
    `结果: ${payload.check_status === "success" ? "正常" : "异常"}`,
  ]
  if (Option.isSome(payload.reason)) {
    lines.push(`原因: ${describeUptimeFailureReason(payload.reason.value)}`)
  }
  if (Option.isSome(payload.http_status_code)) {
    lines.push(`状态码: HTTP ${payload.http_status_code.value}`)
  }
  lines.push(`耗时: ${payload.duration_ms} ms`)
  if (Option.isSome(payload.error_message)) lines.push(`详情: ${payload.error_message.value}`)
  lines.push(`时间: ${firedAtIso}`)
  if (monitorLink !== undefined) lines.push("", `查看详情: ${monitorLink}`)

  return { subject, text: lines.join("\n") }
}

export const formatMonitorEmail = (
  payload: MonitorNotificationPayload,
  options?: { readonly consoleUrl?: string },
): FormattedMonitorEmail =>
  MonitorNotificationPayloadSchema.match(payload, {
    cron: (cron) => formatCronEmail(cron, options),
    uptime: (uptime) => formatUptimeEmail(uptime, options),
  })
