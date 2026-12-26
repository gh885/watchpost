import {
  CronScheduleSchema,
  MAX_CHECKIN_MARGIN_MINUTES,
  MAX_RUNTIME_MINUTES,
  MAX_THRESHOLD,
  MAX_UPTIME_BODY_BYTES,
  MAX_UPTIME_THRESHOLD,
  MAX_UPTIME_TIMEOUT_MS,
  MIN_UPTIME_TIMEOUT_MS,
  type CheckInStatus,
  type CronEnvStatus,
  type CronMonitorStatus,
  type CronSchedule,
  type IntervalUnit,
  type MonitorNotificationEvent,
  type UptimeCheckStatus,
  type UptimeFailureReason,
  type UptimeHealthStatus,
  type UptimeIntervalSeconds,
} from "@watchpost/contract"
import type { TFunction } from "i18next"

import { localizedStandardSchema, type StringFieldSchema } from "#/shared/schema.ts"

import { isMonitorFieldError, type MonitorFieldError } from "./validation.ts"

export const cronStatusLabel = (t: TFunction<"monitors">, status: CronMonitorStatus): string => {
  switch (status) {
    case "active":
      return t("status.active")
    case "disabled":
      return t("status.disabled")
    default:
      return status satisfies never
  }
}

export const cronEnvStatusLabel = (t: TFunction<"monitors">, status: CronEnvStatus): string => {
  switch (status) {
    case "active":
      return t("status.active")
    case "ok":
      return t("status.ok")
    case "error":
      return t("status.error")
    default:
      return status satisfies never
  }
}

export const uptimeHealthStatusLabel = (
  t: TFunction<"monitors">,
  status: UptimeHealthStatus,
): string => {
  switch (status) {
    case "active":
      return t("uptime.status.active")
    case "ok":
      return t("uptime.status.ok")
    case "failed":
      return t("uptime.status.failed")
    default:
      return status satisfies never
  }
}

export const uptimeCheckStatusLabel = (
  t: TFunction<"monitors">,
  status: UptimeCheckStatus,
): string => {
  switch (status) {
    case "success":
      return t("uptime.check.success")
    case "failure":
      return t("uptime.check.failure")
    default:
      return status satisfies never
  }
}

export const uptimeFailureReasonLabel = (
  t: TFunction<"monitors">,
  reason: UptimeFailureReason,
): string => {
  switch (reason) {
    case "timeout":
      return t("uptime.reason.timeout")
    case "dns_error":
      return t("uptime.reason.dnsError")
    case "connection_error":
      return t("uptime.reason.connectionError")
    case "tls_error":
      return t("uptime.reason.tlsError")
    case "ssrf_blocked":
      return t("uptime.reason.ssrfBlocked")
    case "redirect_limit":
      return t("uptime.reason.redirectLimit")
    case "status_mismatch":
      return t("uptime.reason.statusMismatch")
    case "body_mismatch":
      return t("uptime.reason.bodyMismatch")
    case "unknown":
      return t("uptime.reason.unknown")
    default:
      return reason satisfies never
  }
}

export const uptimeIntervalLabel = (
  t: TFunction<"monitors">,
  seconds: UptimeIntervalSeconds,
): string => {
  switch (seconds) {
    case 60:
      return t("uptime.interval.60")
    case 300:
      return t("uptime.interval.300")
    case 600:
      return t("uptime.interval.600")
    case 1200:
      return t("uptime.interval.1200")
    case 1800:
      return t("uptime.interval.1800")
    case 3600:
      return t("uptime.interval.3600")
    default:
      return seconds satisfies never
  }
}

export const checkInStatusLabel = (t: TFunction<"monitors">, status: CheckInStatus): string => {
  switch (status) {
    case "ok":
      return t("checkin.ok")
    case "error":
      return t("checkin.error")
    case "in_progress":
      return t("checkin.inProgress")
    case "missed":
      return t("checkin.missed")
    case "timeout":
      return t("checkin.timeout")
    default:
      return status satisfies never
  }
}

export const intervalUnitLabel = (t: TFunction<"monitors">, unit: IntervalUnit): string => {
  switch (unit) {
    case "minute":
      return t("schedule.unit.minute")
    case "hour":
      return t("schedule.unit.hour")
    case "day":
      return t("schedule.unit.day")
    case "week":
      return t("schedule.unit.week")
    case "month":
      return t("schedule.unit.month")
    case "year":
      return t("schedule.unit.year")
    default:
      return unit satisfies never
  }
}

export const scheduleSummary = (t: TFunction<"monitors">, schedule: CronSchedule): string =>
  CronScheduleSchema.match(schedule, {
    crontab: ({ value }) => value,
    interval: ({ value, unit }) =>
      t("schedule.every", {
        count: value,
        unit: intervalUnitLabel(t, unit),
      }),
  })

export const deliveryEventLabel = (
  t: TFunction<"monitors">,
  event: MonitorNotificationEvent,
): string => {
  switch (event) {
    case "incident_opened":
      return t("delivery.opened")
    case "incident_resolved":
      return t("delivery.resolved")
    default:
      return event satisfies never
  }
}

export const deliveryStateLabel = (
  t: TFunction<"monitors">,
  state: "pending" | "processing" | "delivered" | "failed",
): string => {
  switch (state) {
    case "pending":
      return t("delivery.pending")
    case "processing":
      return t("delivery.processing")
    case "delivered":
      return t("delivery.delivered")
    case "failed":
      return t("delivery.failed")
    default:
      return state satisfies never
  }
}

const monitorErrorLabel = (
  t: TFunction<"monitors">,
  error: MonitorFieldError | undefined,
): string | undefined => {
  if (error === undefined) return undefined
  switch (error) {
    case "nameRequired":
      return t("validation.nameRequired")
    case "slugInvalid":
      return t("validation.slugInvalid")
    case "crontabRequired":
      return t("validation.crontabRequired")
    case "positiveInt":
      return t("validation.positiveInt")
    case "marginRange":
      return t("validation.marginRange", { max: MAX_CHECKIN_MARGIN_MINUTES })
    case "runtimeRange":
      return t("validation.runtimeRange", { max: MAX_RUNTIME_MINUTES })
    case "thresholdRange":
      return t("validation.thresholdRange", { max: MAX_THRESHOLD })
    case "timezoneRequired":
      return t("validation.timezoneRequired")
    case "webhookInvalid":
      return t("validation.webhookInvalid")
    case "emailInvalid":
      return t("validation.emailInvalid")
    case "urlInvalid":
      return t("uptime.validation.urlInvalid")
    case "timeoutRange":
      return t("uptime.validation.timeoutRange", {
        min: MIN_UPTIME_TIMEOUT_MS,
        max: MAX_UPTIME_TIMEOUT_MS,
      })
    case "expectedStatusRange":
      return t("uptime.validation.expectedStatusRange")
    case "uptimeThresholdRange":
      return t("uptime.validation.uptimeThresholdRange", { max: MAX_UPTIME_THRESHOLD })
    case "environmentInvalid":
      return t("uptime.validation.environmentInvalid")
    case "headersInvalid":
      return t("uptime.validation.headersInvalid")
    case "bodyNotAllowed":
      return t("uptime.validation.bodyNotAllowed")
    case "bodyTooLarge":
      return t("uptime.validation.bodyTooLarge", { max: MAX_UPTIME_BODY_BYTES })
    default:
      return error satisfies never
  }
}

export const monitorFieldValidator = <S extends StringFieldSchema>(
  t: TFunction<"monitors">,
  schema: S,
) =>
  localizedStandardSchema(schema, (key) =>
    monitorErrorLabel(t, isMonitorFieldError(key) ? key : undefined),
  )

export const formatDurationMs = (ms: number): string => {
  if (ms < 1000) return `${ms}ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`
  const minutes = Math.floor(ms / 60_000)
  const seconds = Math.round((ms % 60_000) / 1000)
  return seconds > 0 ? `${minutes}m ${seconds}s` : `${minutes}m`
}
