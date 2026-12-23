import {
  DEFAULT_MONITOR_ENVIRONMENT,
  DEFAULT_TIMEZONE,
  MAX_CHECKIN_MARGIN_MINUTES,
  MAX_RUNTIME_MINUTES,
  MAX_THRESHOLD,
  MAX_UPTIME_BODY_BYTES,
  MAX_UPTIME_HEADERS,
  MAX_UPTIME_THRESHOLD,
  MAX_UPTIME_TIMEOUT_MS,
  MIN_UPTIME_TIMEOUT_MS,
  MonitorSlugSchema,
  UptimeIntervalSecondsSchema,
  isAlertWebhookUrl,
  isEmail,
  isEnvironmentName,
  normalizeCrontabExpression,
  slugifyMonitorSlug,
  type AlertAction,
  type IntervalUnit,
  type UpdateCronMonitorInput,
  type UpdateUptimeMonitorInput,
  type UptimeHeader,
  type UptimeHttpMethod,
} from "@watchpost/contract"
import { Option, Schema } from "effect"

import { parseStrictInt } from "#/shared/lib/format.ts"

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
  | "urlInvalid"
  | "timeoutRange"
  | "expectedStatusRange"
  | "uptimeThresholdRange"
  | "environmentInvalid"
  | "headersInvalid"
  | "bodyNotAllowed"
  | "bodyTooLarge"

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

export type UptimeMonitorFormValues = {
  readonly name: string
  readonly url: string
  readonly method: UptimeHttpMethod
  readonly intervalSeconds: string
  readonly timeoutMs: string
  readonly environment: string
  readonly expectedStatus: string
  readonly bodyContains: string
  readonly headersText: string
  readonly body: string
  readonly followRedirects: boolean
  readonly downtimeThreshold: string
  readonly recoveryThreshold: string
  readonly webhook: string
  readonly emails: string
  readonly enabled: boolean
  readonly muted: boolean
}

const isMonitorSlug = Schema.is(MonitorSlugSchema)
const isIntervalSeconds = Schema.is(UptimeIntervalSecondsSchema)
const HEADER_NAME_RE = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/u
const FORBIDDEN_HEADER_NAMES = new Set([
  "host",
  "content-length",
  "connection",
  "transfer-encoding",
  "keep-alive",
  "upgrade",
])

const parsePositiveInt = (raw: string): number | undefined => {
  const parsed = parseStrictInt(raw)
  return parsed !== undefined && parsed >= 1 ? parsed : undefined
}

const parseEmails = (value: string): readonly string[] =>
  value
    .split(/[\s,;]+/u)
    .map((item) => item.trim())
    .filter((item) => item.length > 0)

const buildAlertActions = (webhookRaw: string, emailsRaw: string): AlertAction[] | undefined => {
  const actions: AlertAction[] = []
  const webhook = webhookRaw.trim()
  if (webhook.length > 0) {
    if (!isAlertWebhookUrl(webhook)) return undefined
    actions.push({ type: "webhook", url: webhook })
  }
  for (const email of parseEmails(emailsRaw)) {
    if (!isEmail(email)) return undefined
    actions.push({ type: "email", to: email })
  }
  return actions
}

export const extractAlertActionFields = (
  actions: readonly AlertAction[] | undefined,
): { readonly webhook: string; readonly emails: string } => ({
  webhook: actions?.find((action) => action.type === "webhook")?.url ?? "",
  emails:
    actions
      ?.filter((action) => action.type === "email")
      .map((action) => action.to)
      .join(", ") ?? "",
})

export const validateMonitorName = (value: string): MonitorFieldError | undefined =>
  value.trim().length === 0 ? "nameRequired" : undefined

export const validateMonitorSlug = (value: string): MonitorFieldError | undefined => {
  const trimmed = value.trim()
  if (trimmed.length === 0) return undefined
  return isMonitorSlug(trimmed) ? undefined : "slugInvalid"
}

export const validateCrontab = (value: string): MonitorFieldError | undefined =>
  Option.isSome(normalizeCrontabExpression(value)) ? undefined : "crontabRequired"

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

export const validateMonitorEmails = (value: string): MonitorFieldError | undefined =>
  parseEmails(value).every(isEmail) ? undefined : "emailInvalid"

export const validateUptimeUrl = (value: string): MonitorFieldError | undefined =>
  isAlertWebhookUrl(value.trim()) ? undefined : "urlInvalid"

export const validateUptimeTimeout = (value: string): MonitorFieldError | undefined => {
  const parsed = parseStrictInt(value)
  return parsed !== undefined && parsed >= MIN_UPTIME_TIMEOUT_MS && parsed <= MAX_UPTIME_TIMEOUT_MS
    ? undefined
    : "timeoutRange"
}

export const validateExpectedStatus = (value: string): MonitorFieldError | undefined => {
  const trimmed = value.trim()
  if (trimmed.length === 0) return undefined
  const parsed = parseStrictInt(trimmed)
  return parsed !== undefined && parsed >= 100 && parsed <= 599 ? undefined : "expectedStatusRange"
}

export const validateUptimeThreshold = (value: string): MonitorFieldError | undefined => {
  const parsed = parsePositiveInt(value)
  return parsed !== undefined && parsed <= MAX_UPTIME_THRESHOLD ? undefined : "uptimeThresholdRange"
}

export const validateUptimeEnvironment = (value: string): MonitorFieldError | undefined =>
  isEnvironmentName(value.trim()) ? undefined : "environmentInvalid"

const parseHeadersText = (raw: string): UptimeHeader[] | undefined => {
  const lines = raw
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
  if (lines.length > MAX_UPTIME_HEADERS) return undefined
  const result: UptimeHeader[] = []
  for (const line of lines) {
    const colon = line.indexOf(":")
    if (colon <= 0) return undefined
    const name = line.slice(0, colon).trim()
    const value = line.slice(colon + 1).trim()
    const lowered = name.toLowerCase()
    if (
      !HEADER_NAME_RE.test(name) ||
      FORBIDDEN_HEADER_NAMES.has(lowered) ||
      lowered.startsWith("proxy-")
    ) {
      return undefined
    }
    result.push([name, value])
  }
  return result
}

export const validateUptimeHeaders = (value: string): MonitorFieldError | undefined =>
  parseHeadersText(value) !== undefined ? undefined : "headersInvalid"

export const validateUptimeBody = (
  value: string,
  method: UptimeHttpMethod,
): MonitorFieldError | undefined => {
  if (value.length === 0) return undefined
  if (method === "GET" || method === "HEAD") return "bodyNotAllowed"
  return new TextEncoder().encode(value).byteLength <= MAX_UPTIME_BODY_BYTES
    ? undefined
    : "bodyTooLarge"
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
    schedule = { type: "crontab", value: values.crontab.trim().replaceAll(/\s+/gu, " ") }
  } else {
    const interval = parsePositiveInt(values.intervalValue)
    if (interval === undefined) return undefined
    schedule = { type: "interval", value: interval, unit: values.intervalUnit }
  }

  const actions = buildAlertActions(values.webhook, values.emails)
  if (actions === undefined) return undefined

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

export const buildUptimeMonitorPayload = (
  values: UptimeMonitorFormValues,
): UpdateUptimeMonitorInput | undefined => {
  const name = values.name.trim()
  const url = values.url.trim()
  if (name.length === 0 || !isAlertWebhookUrl(url)) return undefined
  const timeoutMs = parseStrictInt(values.timeoutMs)
  if (
    timeoutMs === undefined ||
    timeoutMs < MIN_UPTIME_TIMEOUT_MS ||
    timeoutMs > MAX_UPTIME_TIMEOUT_MS
  ) {
    return undefined
  }
  const downtimeThreshold = parsePositiveInt(values.downtimeThreshold)
  const recoveryThreshold = parsePositiveInt(values.recoveryThreshold)
  if (
    downtimeThreshold === undefined ||
    downtimeThreshold > MAX_UPTIME_THRESHOLD ||
    recoveryThreshold === undefined ||
    recoveryThreshold > MAX_UPTIME_THRESHOLD
  ) {
    return undefined
  }
  const expectedStatusRaw = values.expectedStatus.trim()
  const expectedStatus =
    expectedStatusRaw.length === 0 ? null : (parseStrictInt(expectedStatusRaw) ?? -1)
  if (expectedStatus !== null && (expectedStatus < 100 || expectedStatus > 599)) return undefined
  const headers = parseHeadersText(values.headersText)
  if (headers === undefined) return undefined
  const rawBody = values.method === "GET" || values.method === "HEAD" ? "" : values.body
  if (validateUptimeBody(rawBody, values.method) !== undefined) return undefined
  const environment = values.environment.trim() || DEFAULT_MONITOR_ENVIRONMENT
  if (!isEnvironmentName(environment)) return undefined
  const actions = buildAlertActions(values.webhook, values.emails)
  if (actions === undefined) return undefined
  const intervalSeconds = parseStrictInt(values.intervalSeconds)
  if (intervalSeconds === undefined || !isIntervalSeconds(intervalSeconds)) return undefined
  const bodyContains = values.bodyContains.trim()

  return {
    name,
    url,
    method: values.method,
    headers,
    body: rawBody.length > 0 ? rawBody : null,
    interval_seconds: intervalSeconds,
    timeout_ms: timeoutMs,
    expected_status: expectedStatus,
    body_contains: bodyContains.length > 0 ? bodyContains : null,
    follow_redirects: values.followRedirects,
    environment,
    status: values.enabled ? "active" : "disabled",
    is_muted: values.muted,
    downtime_threshold: downtimeThreshold,
    recovery_threshold: recoveryThreshold,
    alert_actions: actions,
  }
}
