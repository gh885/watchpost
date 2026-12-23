import {
  MAX_CHECKIN_MARGIN_MINUTES,
  MAX_RUNTIME_MINUTES,
  MAX_THRESHOLD,
  type CheckInStatus,
  type CronEnvStatus,
  type CronMonitorStatus,
  type CronSchedule,
  type IntervalUnit,
  type MonitorNotificationEvent,
} from "@watchpost/contract"
import type { TFunction } from "i18next"

import type { MonitorFieldError } from "./validation.ts"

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
  schedule.type === "crontab"
    ? schedule.value
    : t("schedule.every", {
        count: schedule.value,
        unit: intervalUnitLabel(t, schedule.unit),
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

export const monitorErrorLabel = (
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
    default:
      return error satisfies never
  }
}

export const formatDurationMs = (ms: number): string => {
  if (ms < 1000) return `${ms}ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`
  const minutes = Math.floor(ms / 60_000)
  const seconds = Math.round((ms % 60_000) / 1000)
  return seconds > 0 ? `${minutes}m ${seconds}s` : `${minutes}m`
}
