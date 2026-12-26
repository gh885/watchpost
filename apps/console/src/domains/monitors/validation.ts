import {
  CheckinMarginSchema,
  DEFAULT_MONITOR_ENVIRONMENT,
  DEFAULT_TIMEZONE,
  EnvironmentNameSchema,
  IntervalUnitSchema,
  MAX_MONITOR_ACTIONS,
  MaxRuntimeSchema,
  MonitorSlugSchema,
  ThresholdSchema,
  UptimeExpectedStatusSchema,
  UptimeHeadersSchema,
  UptimeHttpMethodSchema,
  UptimeIntervalSecondsSchema,
  UptimeRequestBodySchema,
  UptimeThresholdSchema,
  UptimeTimeoutMsSchema,
  isAlertWebhookUrl,
  isEnvironmentName,
  normalizeCrontabExpression,
  slugifyMonitorSlug,
  type IntervalUnit,
  type UpdateCronMonitorInput,
  type UpdateUptimeMonitorInput,
  type UptimeHeader,
  type UptimeHttpMethod,
} from "@watchpost/contract"
import { Option, Result, Schema, SchemaGetter } from "effect"

import {
  alertEmailsListSchema,
  alertWebhookSchema,
  buildAlertActions,
  extractAlertActionFields,
} from "#/shared/alert-actions.ts"
import {
  firstSchemaIssueMessage,
  nullableIntStringSchema,
  strictIntForSchema,
  trimmedFilteredStringSchema,
  trimmedStringSchema,
} from "#/shared/schema.ts"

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

const MONITOR_FIELD_ERROR_VALUES = [
  "nameRequired",
  "slugInvalid",
  "crontabRequired",
  "positiveInt",
  "marginRange",
  "runtimeRange",
  "thresholdRange",
  "timezoneRequired",
  "webhookInvalid",
  "emailInvalid",
  "urlInvalid",
  "timeoutRange",
  "expectedStatusRange",
  "uptimeThresholdRange",
  "environmentInvalid",
  "headersInvalid",
  "bodyNotAllowed",
  "bodyTooLarge",
] as const
const monitorFieldErrorSchema = Schema.Literals(MONITOR_FIELD_ERROR_VALUES)
export const isMonitorFieldError = Schema.is(monitorFieldErrorSchema)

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

export const monitorNameSchema = trimmedFilteredStringSchema((value) =>
  value.length === 0 ? "nameRequired" : true,
)

export const monitorSlugSchema = trimmedFilteredStringSchema((value) =>
  value.length === 0 || Schema.is(MonitorSlugSchema)(value) ? true : "slugInvalid",
)

export const monitorCrontabSchema = Schema.String.pipe(
  Schema.decodeTo(Schema.String, {
    decode: SchemaGetter.transform((raw: string) =>
      Option.getOrElse(normalizeCrontabExpression(raw), () => ""),
    ),
    encode: SchemaGetter.transform((value: string) => value),
  }),
  Schema.check(Schema.makeFilter((value: string) => (value.length > 0 ? true : "crontabRequired"))),
)

export const monitorIntervalValueSchema = strictIntForSchema(CheckinMarginSchema, "positiveInt")

export const monitorMarginSchema = strictIntForSchema(CheckinMarginSchema, "marginRange")

export const monitorRuntimeSchema = strictIntForSchema(MaxRuntimeSchema, "runtimeRange")

export const monitorThresholdSchema = strictIntForSchema(ThresholdSchema, "thresholdRange")

export const monitorTimezoneSchema = trimmedFilteredStringSchema((value) =>
  value.length === 0 ? "timezoneRequired" : true,
)

export const monitorWebhookSchema = alertWebhookSchema
export const monitorEmailsSchema = alertEmailsListSchema

export const uptimeUrlSchema = trimmedFilteredStringSchema((value) =>
  isAlertWebhookUrl(value) ? true : "urlInvalid",
)

export const uptimeTimeoutSchema = strictIntForSchema(UptimeTimeoutMsSchema, "timeoutRange")

export const uptimeExpectedStatusSchema = nullableIntStringSchema(
  Schema.is(UptimeExpectedStatusSchema),
  99,
  "expectedStatusRange",
)

export const uptimeThresholdSchema = strictIntForSchema(
  UptimeThresholdSchema,
  "uptimeThresholdRange",
)

export const uptimeEnvironmentSchema = trimmedFilteredStringSchema((value) =>
  isEnvironmentName(value) ? true : "environmentInvalid",
)

const parseHeadersText = (raw: string): UptimeHeader[] | undefined => {
  const lines = raw
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
  const result: UptimeHeader[] = []
  for (const line of lines) {
    const colon = line.indexOf(":")
    if (colon <= 0) return undefined
    result.push([line.slice(0, colon).trim(), line.slice(colon + 1).trim()])
  }
  return Schema.is(UptimeHeadersSchema)(result) ? result : undefined
}

export const uptimeHeadersFieldSchema = Schema.String.pipe(
  Schema.check(
    Schema.makeFilter((raw: string) =>
      parseHeadersText(raw) !== undefined ? true : "headersInvalid",
    ),
  ),
  Schema.decodeTo(UptimeHeadersSchema, {
    decode: SchemaGetter.transform((raw: string) => parseHeadersText(raw) ?? []),
    encode: SchemaGetter.transform((headers: readonly UptimeHeader[]) =>
      headers.map(([name, value]) => `${name}: ${value}`).join("\n"),
    ),
  }),
)

export const uptimeBodyFieldSchema = (method: UptimeHttpMethod) =>
  Schema.String.pipe(
    Schema.check(
      Schema.makeFilter((body: string) => {
        const decoded = Schema.decodeResult(UptimeRequestBodySchema)({ method, body })
        if (Result.isSuccess(decoded)) return true
        return firstSchemaIssueMessage(decoded.failure.issue) === "UptimeBodyNotAllowed"
          ? "bodyNotAllowed"
          : "bodyTooLarge"
      }),
    ),
  )

const uptimeIntervalSchema = strictIntForSchema(UptimeIntervalSecondsSchema, "positiveInt")

const cronCommonFields = {
  name: monitorNameSchema,
  slug: monitorSlugSchema,
  timezone: trimmedStringSchema,
  checkinMargin: monitorMarginSchema,
  maxRuntime: monitorRuntimeSchema,
  failureThreshold: monitorThresholdSchema,
  recoveryThreshold: monitorThresholdSchema,
  webhook: monitorWebhookSchema,
  emails: monitorEmailsSchema,
  enabled: Schema.Boolean,
  muted: Schema.Boolean,
}

const cronFormSchema = Schema.Union([
  Schema.Struct({
    ...cronCommonFields,
    scheduleType: Schema.Literal("crontab"),
    crontab: monitorCrontabSchema,
  }),
  Schema.Struct({
    ...cronCommonFields,
    scheduleType: Schema.Literal("interval"),
    intervalValue: monitorIntervalValueSchema,
    intervalUnit: IntervalUnitSchema,
  }),
])

export const buildCronMonitorPayload = (
  values: CronMonitorFormValues,
): UpdateCronMonitorInput | undefined => {
  const decoded = Schema.decodeOption(cronFormSchema)(values)
  if (Option.isNone(decoded)) return undefined
  const parsed = decoded.value
  const slug = parsed.slug === "" ? slugifyMonitorSlug(parsed.name) : parsed.slug
  if (!Schema.is(MonitorSlugSchema)(slug)) return undefined
  const schedule: UpdateCronMonitorInput["config"]["schedule"] =
    parsed.scheduleType === "crontab"
      ? { type: "crontab", value: parsed.crontab }
      : { type: "interval", value: parsed.intervalValue, unit: parsed.intervalUnit }
  const actions = buildAlertActions(parsed.webhook, parsed.emails, MAX_MONITOR_ACTIONS)
  if (actions === undefined) return undefined
  return {
    name: parsed.name,
    slug,
    status: parsed.enabled ? "active" : "disabled",
    is_muted: parsed.muted,
    config: {
      schedule,
      timezone: parsed.timezone === "" ? DEFAULT_TIMEZONE : parsed.timezone,
      checkin_margin: parsed.checkinMargin,
      max_runtime: parsed.maxRuntime,
      failure_issue_threshold: parsed.failureThreshold,
      recovery_threshold: parsed.recoveryThreshold,
    },
    alert_actions: actions,
  }
}

const uptimeFormSchema = Schema.Struct({
  name: monitorNameSchema,
  url: uptimeUrlSchema,
  method: UptimeHttpMethodSchema,
  intervalSeconds: uptimeIntervalSchema,
  timeoutMs: uptimeTimeoutSchema,
  environment: trimmedStringSchema,
  expectedStatus: uptimeExpectedStatusSchema,
  bodyContains: trimmedStringSchema,
  headersText: uptimeHeadersFieldSchema,
  followRedirects: Schema.Boolean,
  downtimeThreshold: uptimeThresholdSchema,
  recoveryThreshold: uptimeThresholdSchema,
  webhook: monitorWebhookSchema,
  emails: monitorEmailsSchema,
  enabled: Schema.Boolean,
  muted: Schema.Boolean,
})

export const buildUptimeMonitorPayload = (
  values: UptimeMonitorFormValues,
): UpdateUptimeMonitorInput | undefined => {
  const decoded = Schema.decodeOption(uptimeFormSchema)(values)
  if (Option.isNone(decoded)) return undefined
  const parsed = decoded.value
  const rawBody = parsed.method === "GET" || parsed.method === "HEAD" ? "" : values.body
  if (Option.isNone(Schema.decodeOption(uptimeBodyFieldSchema(parsed.method))(rawBody))) {
    return undefined
  }
  const environment = parsed.environment === "" ? DEFAULT_MONITOR_ENVIRONMENT : parsed.environment
  if (!Schema.is(EnvironmentNameSchema)(environment)) return undefined
  const actions = buildAlertActions(parsed.webhook, parsed.emails, MAX_MONITOR_ACTIONS)
  if (actions === undefined) return undefined
  const intervalSeconds = parsed.intervalSeconds
  if (!Schema.is(UptimeIntervalSecondsSchema)(intervalSeconds)) return undefined
  return {
    name: parsed.name,
    url: parsed.url,
    method: parsed.method,
    headers: parsed.headersText,
    body: rawBody.length > 0 ? Option.some(rawBody) : Option.none(),
    interval_seconds: intervalSeconds,
    timeout_ms: parsed.timeoutMs,
    expected_status: parsed.expectedStatus,
    body_contains:
      parsed.bodyContains.length > 0 ? Option.some(parsed.bodyContains) : Option.none(),
    follow_redirects: parsed.followRedirects,
    environment,
    status: parsed.enabled ? "active" : "disabled",
    is_muted: parsed.muted,
    downtime_threshold: parsed.downtimeThreshold,
    recovery_threshold: parsed.recoveryThreshold,
    alert_actions: actions,
  }
}
