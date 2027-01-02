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

const cronStatusLabels = {
  active: (t: TFunction<"monitors">) => t("status.active"),
  disabled: (t: TFunction<"monitors">) => t("status.disabled"),
} satisfies Record<CronMonitorStatus, Label>

export const cronStatusLabel = (t: TFunction<"monitors">, status: CronMonitorStatus): string =>
  cronStatusLabels[status](t)

const cronEnvStatusLabels = {
  active: (t: TFunction<"monitors">) => t("status.active"),
  ok: (t: TFunction<"monitors">) => t("status.ok"),
  error: (t: TFunction<"monitors">) => t("status.error"),
} satisfies Record<CronEnvStatus, Label>

export const cronEnvStatusLabel = (t: TFunction<"monitors">, status: CronEnvStatus): string =>
  cronEnvStatusLabels[status](t)

const uptimeHealthStatusLabels = {
  active: (t: TFunction<"monitors">) => t("uptime.status.active"),
  ok: (t: TFunction<"monitors">) => t("uptime.status.ok"),
  failed: (t: TFunction<"monitors">) => t("uptime.status.failed"),
} satisfies Record<UptimeHealthStatus, Label>

export const uptimeHealthStatusLabel = (
  t: TFunction<"monitors">,
  status: UptimeHealthStatus,
): string => uptimeHealthStatusLabels[status](t)

const uptimeCheckStatusLabels = {
  success: (t: TFunction<"monitors">) => t("uptime.check.success"),
  failure: (t: TFunction<"monitors">) => t("uptime.check.failure"),
} satisfies Record<UptimeCheckStatus, Label>

export const uptimeCheckStatusLabel = (
  t: TFunction<"monitors">,
  status: UptimeCheckStatus,
): string => uptimeCheckStatusLabels[status](t)

const uptimeFailureReasonLabels = {
  timeout: (t: TFunction<"monitors">) => t("uptime.reason.timeout"),
  dns_error: (t: TFunction<"monitors">) => t("uptime.reason.dnsError"),
  connection_error: (t: TFunction<"monitors">) => t("uptime.reason.connectionError"),
  tls_error: (t: TFunction<"monitors">) => t("uptime.reason.tlsError"),
  ssrf_blocked: (t: TFunction<"monitors">) => t("uptime.reason.ssrfBlocked"),
  redirect_limit: (t: TFunction<"monitors">) => t("uptime.reason.redirectLimit"),
  status_mismatch: (t: TFunction<"monitors">) => t("uptime.reason.statusMismatch"),
  body_mismatch: (t: TFunction<"monitors">) => t("uptime.reason.bodyMismatch"),
  unknown: (t: TFunction<"monitors">) => t("uptime.reason.unknown"),
} satisfies Record<UptimeFailureReason, Label>

export const uptimeFailureReasonLabel = (
  t: TFunction<"monitors">,
  reason: UptimeFailureReason,
): string => uptimeFailureReasonLabels[reason](t)

const uptimeIntervalLabels = {
  60: (t: TFunction<"monitors">) => t("uptime.interval.60"),
  300: (t: TFunction<"monitors">) => t("uptime.interval.300"),
  600: (t: TFunction<"monitors">) => t("uptime.interval.600"),
  1200: (t: TFunction<"monitors">) => t("uptime.interval.1200"),
  1800: (t: TFunction<"monitors">) => t("uptime.interval.1800"),
  3600: (t: TFunction<"monitors">) => t("uptime.interval.3600"),
} satisfies Record<UptimeIntervalSeconds, Label>

export const uptimeIntervalLabel = (
  t: TFunction<"monitors">,
  seconds: UptimeIntervalSeconds,
): string => uptimeIntervalLabels[seconds](t)

const checkInStatusLabels = {
  ok: (t: TFunction<"monitors">) => t("checkin.ok"),
  error: (t: TFunction<"monitors">) => t("checkin.error"),
  in_progress: (t: TFunction<"monitors">) => t("checkin.inProgress"),
  missed: (t: TFunction<"monitors">) => t("checkin.missed"),
  timeout: (t: TFunction<"monitors">) => t("checkin.timeout"),
} satisfies Record<CheckInStatus, Label>

export const checkInStatusLabel = (t: TFunction<"monitors">, status: CheckInStatus): string =>
  checkInStatusLabels[status](t)

const intervalUnitLabels = {
  minute: (t: TFunction<"monitors">) => t("schedule.unit.minute"),
  hour: (t: TFunction<"monitors">) => t("schedule.unit.hour"),
  day: (t: TFunction<"monitors">) => t("schedule.unit.day"),
  week: (t: TFunction<"monitors">) => t("schedule.unit.week"),
  month: (t: TFunction<"monitors">) => t("schedule.unit.month"),
  year: (t: TFunction<"monitors">) => t("schedule.unit.year"),
} satisfies Record<IntervalUnit, Label>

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

const deliveryEventLabels = {
  incident_opened: (t: TFunction<"monitors">) => t("delivery.opened"),
  incident_resolved: (t: TFunction<"monitors">) => t("delivery.resolved"),
} satisfies Record<MonitorNotificationEvent, Label>

export const deliveryEventLabel = (
  t: TFunction<"monitors">,
  event: MonitorNotificationEvent,
): string => deliveryEventLabels[event](t)

const deliveryStateLabels = {
  pending: (t: TFunction<"monitors">) => t("delivery.pending"),
  processing: (t: TFunction<"monitors">) => t("delivery.processing"),
  delivered: (t: TFunction<"monitors">) => t("delivery.delivered"),
  failed: (t: TFunction<"monitors">) => t("delivery.failed"),
} satisfies Record<"pending" | "processing" | "delivered" | "failed", Label>

export const deliveryStateLabel = (
  t: TFunction<"monitors">,
  state: keyof typeof deliveryStateLabels,
): string => deliveryStateLabels[state](t)

const monitorErrorLabels = {
  nameRequired: (t: TFunction<"monitors">) => t("validation.nameRequired"),
  slugInvalid: (t: TFunction<"monitors">) => t("validation.slugInvalid"),
  crontabRequired: (t: TFunction<"monitors">) => t("validation.crontabRequired"),
  positiveInt: (t: TFunction<"monitors">) => t("validation.positiveInt"),
  marginRange: (t: TFunction<"monitors">) =>
    t("validation.marginRange", { max: MAX_CHECKIN_MARGIN_MINUTES }),
  runtimeRange: (t: TFunction<"monitors">) =>
    t("validation.runtimeRange", { max: MAX_RUNTIME_MINUTES }),
  thresholdRange: (t: TFunction<"monitors">) =>
    t("validation.thresholdRange", { max: MAX_THRESHOLD }),
  timezoneRequired: (t: TFunction<"monitors">) => t("validation.timezoneRequired"),
  webhookInvalid: (t: TFunction<"monitors">) => t("validation.webhookInvalid"),
  emailInvalid: (t: TFunction<"monitors">) => t("validation.emailInvalid"),
  tooManyActions: (t: TFunction<"monitors">) =>
    t("settings:alerts.dialog.tooManyActions", { max: MAX_MONITOR_ACTIONS }),
  urlInvalid: (t: TFunction<"monitors">) => t("uptime.validation.urlInvalid"),
  timeoutRange: (t: TFunction<"monitors">) =>
    t("uptime.validation.timeoutRange", {
      min: MIN_UPTIME_TIMEOUT_MS,
      max: MAX_UPTIME_TIMEOUT_MS,
    }),
  expectedStatusRange: (t: TFunction<"monitors">) => t("uptime.validation.expectedStatusRange"),
  uptimeThresholdRange: (t: TFunction<"monitors">) =>
    t("uptime.validation.uptimeThresholdRange", { max: MAX_UPTIME_THRESHOLD }),
  environmentInvalid: (t: TFunction<"monitors">) => t("uptime.validation.environmentInvalid"),
  headersInvalid: (t: TFunction<"monitors">) => t("uptime.validation.headersInvalid"),
  bodyNotAllowed: (t: TFunction<"monitors">) => t("uptime.validation.bodyNotAllowed"),
  bodyTooLarge: (t: TFunction<"monitors">) =>
    t("uptime.validation.bodyTooLarge", { max: MAX_UPTIME_BODY_BYTES }),
} satisfies Record<MonitorFieldError, Label>

export const monitorError = (t: TFunction<"monitors">) => (key: string) => {
  const error = isMonitorFieldError(key) ? key : undefined
  return error === undefined ? undefined : monitorErrorLabels[error](t)
}
