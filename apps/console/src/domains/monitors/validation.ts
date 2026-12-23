import {
  DEFAULT_TIMEZONE,
  MAX_CHECKIN_MARGIN_MINUTES,
  MAX_RUNTIME_MINUTES,
  MAX_THRESHOLD,
  MonitorSlugSchema,
  isAlertEmail,
  isAlertWebhookUrl,
  slugifyMonitorSlug,
  type AlertAction,
  type IntervalUnit,
  type UpdateCronMonitorInput,
} from "@watchpost/contract"
import { Schema } from "effect"

export type MonitorFieldError =
  | "nameRequired"
  | "slugInvalid"
  | "crontabRequired"
  | "positiveInt"
  | "marginRange"
  | "runtimeRange"
  | "thresholdRange"
  | "timezoneRequired"
  | "webhookInvalid"
  | "emailInvalid"

export type CronMonitorFormValues = {
  readonly name: string
  readonly slug: string
  readonly scheduleType: "crontab" | "interval"
  readonly crontab: string
  readonly intervalValue: string
  readonly intervalUnit: IntervalUnit
  readonly timezone: string
  readonly checkinMargin: string
  readonly maxRuntime: string
  readonly failureThreshold: string
  readonly recoveryThreshold: string
  readonly webhook: string
  readonly emails: string
  readonly enabled: boolean
  readonly muted: boolean
}

const isMonitorSlug = Schema.is(MonitorSlugSchema)
const NONSTANDARD_ALIASES = new Set([
  "@yearly",
  "@annually",
  "@monthly",
  "@weekly",
  "@daily",
  "@hourly",
])

const parsePositiveInt = (raw: string): number | undefined => {
  const trimmed = raw.trim()
  if (!/^\d+$/u.test(trimmed)) return undefined
  const parsed = Number.parseInt(trimmed, 10)
  return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : undefined
}

export const validateMonitorName = (value: string): MonitorFieldError | undefined =>
  value.trim().length === 0 ? "nameRequired" : undefined

export const validateMonitorSlug = (value: string): MonitorFieldError | undefined => {
  const trimmed = value.trim()
  if (trimmed.length === 0) return undefined
  return isMonitorSlug(trimmed) ? undefined : "slugInvalid"
}

export const validateCrontab = (value: string): MonitorFieldError | undefined => {
  const normalized = value.trim().replaceAll(/\s+/g, " ")
  if (normalized.length === 0) return "crontabRequired"
  if (normalized.startsWith("@")) {
    return NONSTANDARD_ALIASES.has(normalized.toLowerCase()) ? undefined : "crontabRequired"
  }
  return normalized.split(" ").length === 5 ? undefined : "crontabRequired"
}

export const validateIntervalValue = (value: string): MonitorFieldError | undefined => {
  const parsed = parsePositiveInt(value)
  return parsed !== undefined && parsed <= MAX_CHECKIN_MARGIN_MINUTES ? undefined : "positiveInt"
}

export const validateMargin = (value: string): MonitorFieldError | undefined => {
  const parsed = parsePositiveInt(value)
  return parsed !== undefined && parsed <= MAX_CHECKIN_MARGIN_MINUTES ? undefined : "marginRange"
}

export const validateRuntime = (value: string): MonitorFieldError | undefined => {
  const parsed = parsePositiveInt(value)
  return parsed !== undefined && parsed <= MAX_RUNTIME_MINUTES ? undefined : "runtimeRange"
}

export const validateThreshold = (value: string): MonitorFieldError | undefined => {
  const parsed = parsePositiveInt(value)
  return parsed !== undefined && parsed <= MAX_THRESHOLD ? undefined : "thresholdRange"
}

export const validateTimezone = (value: string): MonitorFieldError | undefined =>
  value.trim().length === 0 ? "timezoneRequired" : undefined

export const validateMonitorWebhook = (value: string): MonitorFieldError | undefined => {
  const trimmed = value.trim()
  if (trimmed.length === 0) return undefined
  return isAlertWebhookUrl(trimmed) ? undefined : "webhookInvalid"
}

const parseEmails = (value: string): readonly string[] =>
  value
    .split(/[\s,;]+/u)
    .map((item) => item.trim())
    .filter((item) => item.length > 0)

export const validateMonitorEmails = (value: string): MonitorFieldError | undefined => {
  const list = parseEmails(value)
  return list.every(isAlertEmail) ? undefined : "emailInvalid"
}

export const buildCronMonitorPayload = (
  values: CronMonitorFormValues,
): UpdateCronMonitorInput | undefined => {
  const name = values.name.trim()
  if (name.length === 0) return undefined
  const slug = values.slug.trim() || slugifyMonitorSlug(name)
  if (!isMonitorSlug(slug)) return undefined
  const margin = parsePositiveInt(values.checkinMargin)
  const runtime = parsePositiveInt(values.maxRuntime)
  const failThreshold = parsePositiveInt(values.failureThreshold)
  const recoverThreshold = parsePositiveInt(values.recoveryThreshold)
  if (
    margin === undefined ||
    runtime === undefined ||
    failThreshold === undefined ||
    recoverThreshold === undefined
  ) {
    return undefined
  }
  let schedule: UpdateCronMonitorInput["config"]["schedule"]
  if (values.scheduleType === "crontab") {
    if (validateCrontab(values.crontab) !== undefined) return undefined
    schedule = { type: "crontab", value: values.crontab.trim().replaceAll(/\s+/g, " ") }
  } else {
    const interval = parsePositiveInt(values.intervalValue)
    if (interval === undefined) return undefined
    schedule = { type: "interval", value: interval, unit: values.intervalUnit }
  }

  const actions: AlertAction[] = []
  const webhook = values.webhook.trim()
  if (webhook.length > 0) {
    if (!isAlertWebhookUrl(webhook)) return undefined
    actions.push({ type: "webhook", url: webhook })
  }
  for (const email of parseEmails(values.emails)) {
    if (!isAlertEmail(email)) return undefined
    actions.push({ type: "email", to: email })
  }

  return {
    name,
    slug,
    status: values.enabled ? "active" : "disabled",
    is_muted: values.muted,
    config: {
      schedule,
      timezone: values.timezone.trim() || DEFAULT_TIMEZONE,
      checkin_margin: margin,
      max_runtime: runtime,
      failure_issue_threshold: failThreshold,
      recovery_threshold: recoverThreshold,
    },
    alert_actions: actions,
  }
}
