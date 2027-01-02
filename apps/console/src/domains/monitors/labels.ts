import {
  CronScheduleSchema,
  MAX_CHECKIN_MARGIN_MINUTES,
  MAX_MONITOR_ACTIONS,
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
  type DeliveryState,
  type IntervalUnit,
  type MonitorNotificationEvent,
  type UptimeCheckStatus,
  type UptimeFailureReason,
  type UptimeHealthStatus,
  type UptimeIntervalSeconds,
} from "@watchpost/contract"
import type { TFunction } from "i18next"

import { isMonitorFieldError, type MonitorFieldError } from "./validation.ts"

type Label = (t: TFunction<"monitors">) => string

const cronStatusLabels: Readonly<Record<CronMonitorStatus, Label>> = {
  active: (t) => t("status.active"),
  disabled: (t) => t("status.disabled"),
}

export const cronStatusLabel = (t: TFunction<"monitors">, status: CronMonitorStatus): string =>
  cronStatusLabels[status](t)

const cronEnvStatusLabels: Readonly<Record<CronEnvStatus, Label>> = {
  active: (t) => t("status.active"),
  ok: (t) => t("status.ok"),
  error: (t) => t("status.error"),
}

export const cronEnvStatusLabel = (t: TFunction<"monitors">, status: CronEnvStatus): string =>
  cronEnvStatusLabels[status](t)

const uptimeHealthStatusLabels: Readonly<Record<UptimeHealthStatus, Label>> = {
  active: (t) => t("uptime.status.active"),
  ok: (t) => t("uptime.status.ok"),
  failed: (t) => t("uptime.status.failed"),
}

export const uptimeHealthStatusLabel = (
  t: TFunction<"monitors">,
  status: UptimeHealthStatus,
): string => uptimeHealthStatusLabels[status](t)

const uptimeCheckStatusLabels: Readonly<Record<UptimeCheckStatus, Label>> = {
  success: (t) => t("uptime.check.success"),
  failure: (t) => t("uptime.check.failure"),
}

export const uptimeCheckStatusLabel = (
  t: TFunction<"monitors">,
  status: UptimeCheckStatus,
): string => uptimeCheckStatusLabels[status](t)

const uptimeFailureReasonLabels: Readonly<Record<UptimeFailureReason, Label>> = {
  timeout: (t) => t("uptime.reason.timeout"),
  dns_error: (t) => t("uptime.reason.dnsError"),
  connection_error: (t) => t("uptime.reason.connectionError"),
  tls_error: (t) => t("uptime.reason.tlsError"),
  ssrf_blocked: (t) => t("uptime.reason.ssrfBlocked"),
  redirect_limit: (t) => t("uptime.reason.redirectLimit"),
  status_mismatch: (t) => t("uptime.reason.statusMismatch"),
  body_mismatch: (t) => t("uptime.reason.bodyMismatch"),
  unknown: (t) => t("uptime.reason.unknown"),
}

export const uptimeFailureReasonLabel = (
  t: TFunction<"monitors">,
  reason: UptimeFailureReason,
): string => uptimeFailureReasonLabels[reason](t)

const uptimeIntervalLabels: Readonly<Record<UptimeIntervalSeconds, Label>> = {
  60: (t) => t("uptime.interval.60"),
  300: (t) => t("uptime.interval.300"),
  600: (t) => t("uptime.interval.600"),
  1200: (t) => t("uptime.interval.1200"),
  1800: (t) => t("uptime.interval.1800"),
  3600: (t) => t("uptime.interval.3600"),
}

export const uptimeIntervalLabel = (
  t: TFunction<"monitors">,
  seconds: UptimeIntervalSeconds,
): string => uptimeIntervalLabels[seconds](t)

const checkInStatusLabels: Readonly<Record<CheckInStatus, Label>> = {
  ok: (t) => t("checkin.ok"),
  error: (t) => t("checkin.error"),
  in_progress: (t) => t("checkin.inProgress"),
  missed: (t) => t("checkin.missed"),
  timeout: (t) => t("checkin.timeout"),
}

export const checkInStatusLabel = (t: TFunction<"monitors">, status: CheckInStatus): string =>
  checkInStatusLabels[status](t)

const intervalUnitLabels: Readonly<Record<IntervalUnit, Label>> = {
  minute: (t) => t("schedule.unit.minute"),
  hour: (t) => t("schedule.unit.hour"),
  day: (t) => t("schedule.unit.day"),
  week: (t) => t("schedule.unit.week"),
  month: (t) => t("schedule.unit.month"),
  year: (t) => t("schedule.unit.year"),
}

export const intervalUnitLabel = (t: TFunction<"monitors">, unit: IntervalUnit): string =>
  intervalUnitLabels[unit](t)

export const scheduleSummary = (t: TFunction<"monitors">, schedule: CronSchedule): string =>
  CronScheduleSchema.match(schedule, {
    crontab: ({ value }) => value,
    interval: ({ value, unit }) =>
      t("schedule.every", {
        count: value,
        unit: intervalUnitLabel(t, unit),
      }),
  })

const deliveryEventLabels: Readonly<Record<MonitorNotificationEvent, Label>> = {
  incident_opened: (t) => t("delivery.opened"),
  incident_resolved: (t) => t("delivery.resolved"),
}

export const deliveryEventLabel = (
  t: TFunction<"monitors">,
  event: MonitorNotificationEvent,
): string => deliveryEventLabels[event](t)

const deliveryStateLabels: Readonly<Record<DeliveryState, Label>> = {
  pending: (t) => t("delivery.pending"),
  processing: (t) => t("delivery.processing"),
  delivered: (t) => t("delivery.delivered"),
  failed: (t) => t("delivery.failed"),
}

export const deliveryStateLabel = (t: TFunction<"monitors">, state: DeliveryState): string =>
  deliveryStateLabels[state](t)

const monitorErrorLabels: Readonly<Record<MonitorFieldError, Label>> = {
  nameRequired: (t) => t("validation.nameRequired"),
  slugInvalid: (t) => t("validation.slugInvalid"),
  crontabRequired: (t) => t("validation.crontabRequired"),
  positiveInt: (t) => t("validation.positiveInt"),
  marginRange: (t) => t("validation.marginRange", { max: MAX_CHECKIN_MARGIN_MINUTES }),
  runtimeRange: (t) => t("validation.runtimeRange", { max: MAX_RUNTIME_MINUTES }),
  thresholdRange: (t) => t("validation.thresholdRange", { max: MAX_THRESHOLD }),
  timezoneRequired: (t) => t("validation.timezoneRequired"),
  webhookInvalid: (t) => t("validation.webhookInvalid"),
  emailInvalid: (t) => t("validation.emailInvalid"),
  tooManyActions: (t) => t("settings:alerts.dialog.tooManyActions", { max: MAX_MONITOR_ACTIONS }),
  urlInvalid: (t) => t("uptime.validation.urlInvalid"),
  timeoutRange: (t) =>
    t("uptime.validation.timeoutRange", {
      min: MIN_UPTIME_TIMEOUT_MS,
      max: MAX_UPTIME_TIMEOUT_MS,
    }),
  expectedStatusRange: (t) => t("uptime.validation.expectedStatusRange"),
  uptimeThresholdRange: (t) =>
    t("uptime.validation.uptimeThresholdRange", { max: MAX_UPTIME_THRESHOLD }),
  environmentInvalid: (t) => t("uptime.validation.environmentInvalid"),
  headersInvalid: (t) => t("uptime.validation.headersInvalid"),
  bodyNotAllowed: (t) => t("uptime.validation.bodyNotAllowed"),
  bodyTooLarge: (t) => t("uptime.validation.bodyTooLarge", { max: MAX_UPTIME_BODY_BYTES }),
}

export const monitorError = (t: TFunction<"monitors">) => (key: string) => {
  const error = isMonitorFieldError(key) ? key : undefined
  return error === undefined ? undefined : monitorErrorLabels[error](t)
}
