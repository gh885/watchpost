import {
  DEFAULT_MONITOR_ENVIRONMENT,
  DEFAULT_TIMEZONE,
  MAX_CHECKIN_MARGIN_MINUTES,
  MAX_MONITOR_ACTIONS,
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
  isValidUptimeHeaderName,
  normalizeCrontabExpression,
  slugifyMonitorSlug,
  type IntervalUnit,
  type UpdateCronMonitorInput,
  type UpdateUptimeMonitorInput,
  type UptimeHeader,
  type UptimeHttpMethod,
} from "@watchpost/contract"
import { Option, Schema } from "effect"

import {
  buildAlertActions,
  extractAlertActionFields,
  isValidOptionalWebhookUrl,
  parseAlertEmails,
} from "#/shared/alert-actions.ts"
import { parseStrictInt } from "#/shared/format.ts"

export { extractAlertActionFields }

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

const parseIntInRange = (raw: string, min: number, max: number): number | undefined => {
  const parsed = parseStrictInt(raw)
  return parsed !== undefined && parsed >= min && parsed <= max ? parsed : undefined
}

const validateIntRange = (
  value: string,
  min: number,
  max: number,
  error: MonitorFieldError,
): MonitorFieldError | undefined =>
  parseIntInRange(value, min, max) !== undefined ? undefined : error

export const validateMonitorName = (value: string): MonitorFieldError | undefined =>
  value.trim().length === 0 ? "nameRequired" : undefined

export const validateMonitorSlug = (value: string): MonitorFieldError | undefined => {
  const trimmed = value.trim()
  return trimmed.length === 0 || isMonitorSlug(trimmed) ? undefined : "slugInvalid"
}

export const validateCrontab = (value: string): MonitorFieldError | undefined =>
  Option.isSome(normalizeCrontabExpression(value)) ? undefined : "crontabRequired"

export const validateIntervalValue = (value: string): MonitorFieldError | undefined =>
  validateIntRange(value, 1, MAX_CHECKIN_MARGIN_MINUTES, "positiveInt")

export const validateMargin = (value: string): MonitorFieldError | undefined =>
  validateIntRange(value, 1, MAX_CHECKIN_MARGIN_MINUTES, "marginRange")

export const validateRuntime = (value: string): MonitorFieldError | undefined =>
  validateIntRange(value, 1, MAX_RUNTIME_MINUTES, "runtimeRange")

export const validateThreshold = (value: string): MonitorFieldError | undefined =>
  validateIntRange(value, 1, MAX_THRESHOLD, "thresholdRange")

export const validateTimezone = (value: string): MonitorFieldError | undefined =>
  value.trim().length === 0 ? "timezoneRequired" : undefined

export const validateMonitorWebhook = (value: string): MonitorFieldError | undefined =>
  isValidOptionalWebhookUrl(value) ? undefined : "webhookInvalid"

export const validateMonitorEmails = (value: string): MonitorFieldError | undefined =>
  parseAlertEmails(value).every(isEmail) ? undefined : "emailInvalid"

export const validateUptimeUrl = (value: string): MonitorFieldError | undefined =>
  isAlertWebhookUrl(value.trim()) ? undefined : "urlInvalid"

export const validateUptimeTimeout = (value: string): MonitorFieldError | undefined =>
  validateIntRange(value, MIN_UPTIME_TIMEOUT_MS, MAX_UPTIME_TIMEOUT_MS, "timeoutRange")

export const validateExpectedStatus = (value: string): MonitorFieldError | undefined => {
  const trimmed = value.trim()
  return trimmed.length === 0
    ? undefined
    : validateIntRange(trimmed, 100, 599, "expectedStatusRange")
}

export const validateUptimeThreshold = (value: string): MonitorFieldError | undefined =>
  validateIntRange(value, 1, MAX_UPTIME_THRESHOLD, "uptimeThresholdRange")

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
    if (!isValidUptimeHeaderName(name)) return undefined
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
  const margin = parseIntInRange(values.checkinMargin, 1, MAX_CHECKIN_MARGIN_MINUTES)
  const runtime = parseIntInRange(values.maxRuntime, 1, MAX_RUNTIME_MINUTES)
  const failThreshold = parseIntInRange(values.failureThreshold, 1, MAX_THRESHOLD)
  const recoverThreshold = parseIntInRange(values.recoveryThreshold, 1, MAX_THRESHOLD)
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
    const normalized = normalizeCrontabExpression(values.crontab)
    if (Option.isNone(normalized)) return undefined
    schedule = { type: "crontab", value: normalized.value }
  } else {
    const interval = parseIntInRange(values.intervalValue, 1, MAX_CHECKIN_MARGIN_MINUTES)
    if (interval === undefined) return undefined
    schedule = { type: "interval", value: interval, unit: values.intervalUnit }
  }

  const actions = buildAlertActions(values.webhook, values.emails, MAX_MONITOR_ACTIONS)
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
  const timeoutMs = parseIntInRange(values.timeoutMs, MIN_UPTIME_TIMEOUT_MS, MAX_UPTIME_TIMEOUT_MS)
  const downtimeThreshold = parseIntInRange(values.downtimeThreshold, 1, MAX_UPTIME_THRESHOLD)
  const recoveryThreshold = parseIntInRange(values.recoveryThreshold, 1, MAX_UPTIME_THRESHOLD)
  if (
    timeoutMs === undefined ||
    downtimeThreshold === undefined ||
    recoveryThreshold === undefined
  ) {
    return undefined
  }
  const expectedStatusRaw = values.expectedStatus.trim()
  const expectedStatus =
    expectedStatusRaw.length === 0 ? null : parseIntInRange(expectedStatusRaw, 100, 599)
  if (expectedStatus === undefined) return undefined
  const headers = parseHeadersText(values.headersText)
  if (headers === undefined) return undefined
  const rawBody = values.method === "GET" || values.method === "HEAD" ? "" : values.body
  if (validateUptimeBody(rawBody, values.method) !== undefined) return undefined
  const environment = values.environment.trim() || DEFAULT_MONITOR_ENVIRONMENT
  if (!isEnvironmentName(environment)) return undefined
  const actions = buildAlertActions(values.webhook, values.emails, MAX_MONITOR_ACTIONS)
  if (actions === undefined) return undefined
  const intervalSeconds = parseStrictInt(values.intervalSeconds)
  if (intervalSeconds === undefined || !isIntervalSeconds(intervalSeconds)) return undefined
  const bodyContains = values.bodyContains.trim()

  return {
    name,
    url,
    method: values.method,
    headers,
    body: rawBody.length > 0 ? Option.some(rawBody) : Option.none(),
    interval_seconds: intervalSeconds,
    timeout_ms: timeoutMs,
    expected_status: Option.fromNullOr(expectedStatus),
    body_contains: bodyContains.length > 0 ? Option.some(bodyContains) : Option.none(),
    follow_redirects: values.followRedirects,
    environment,
    status: values.enabled ? "active" : "disabled",
    is_muted: values.muted,
    downtime_threshold: downtimeThreshold,
    recovery_threshold: recoveryThreshold,
    alert_actions: actions,
  }
}
