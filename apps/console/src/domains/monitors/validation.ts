import {
  CheckinMarginSchema,
  CronScheduleSchema,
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
  firstSchemaIssueMessage,
  normalizeCrontabExpression,
  slugifyMonitorSlug,
  type AlertAction,
  type IntervalUnit,
  type UpdateCronMonitorInput,
  type UpdateUptimeMonitorInput,
  type UptimeHeader,
} from "@watchpost/contract"
import { Effect, Option, Result, Schema, SchemaGetter, SchemaIssue } from "effect"

import {
  actionCountLimit,
  alertEmailsFieldSchema,
  alertWebhookSchema,
  buildAlertActions,
} from "#/domains/alerts/alert-actions.ts"
import {
  formDecoder,
  nullableIntStringSchema,
  strictIntForSchema,
  trimmedFilteredStringSchema,
} from "#/shared/schema.ts"

const monitorFieldErrorSchema = Schema.Literals([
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
  "tooManyActions",
  "urlInvalid",
  "timeoutRange",
  "expectedStatusRange",
  "uptimeThresholdRange",
  "environmentInvalid",
  "headersInvalid",
  "bodyNotAllowed",
  "bodyTooLarge",
])
export type MonitorFieldError = typeof monitorFieldErrorSchema.Type
export const isMonitorFieldError = Schema.is(monitorFieldErrorSchema)

const commonFields = {
  name: trimmedFilteredStringSchema((value) => value.length > 0 || "nameRequired"),
  webhook: alertWebhookSchema,
  emails: alertEmailsFieldSchema,
  enabled: Schema.Boolean,
  muted: Schema.Boolean,
}

const monitorCrontabSchema = Schema.String.pipe(
  Schema.decodeTo(CronScheduleSchema.cases.crontab.fields.value, {
    decode: SchemaGetter.transformEffect((raw: string) =>
      Effect.fromOption(normalizeCrontabExpression(raw)).pipe(
        Effect.mapError(() => new SchemaIssue.InvalidValue({ message: "crontabRequired" })),
      ),
    ),
    encode: SchemaGetter.passthrough(),
  }),
)

const monitorThresholdSchema = strictIntForSchema(ThresholdSchema, "thresholdRange")
const cronCommonFields = {
  ...commonFields,
  slug: Schema.Trim,
  timezone: trimmedFilteredStringSchema((value) => value.length > 0 || "timezoneRequired"),
  checkinMargin: strictIntForSchema(CheckinMarginSchema, "marginRange"),
  maxRuntime: strictIntForSchema(MaxRuntimeSchema, "runtimeRange"),
  failureThreshold: monitorThresholdSchema,
  recoveryThreshold: monitorThresholdSchema,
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
    intervalValue: strictIntForSchema(
      CronScheduleSchema.cases.interval.fields.value,
      "positiveInt",
    ),
    intervalUnit: IntervalUnitSchema,
  }),
]).pipe(
  Schema.decode({
    decode: SchemaGetter.transform((value) =>
      value.slug === "" ? { ...value, slug: slugifyMonitorSlug(value.name) } : value,
    ),
    encode: SchemaGetter.passthrough(),
  }),
  Schema.check(
    actionCountLimit(MAX_MONITOR_ACTIONS),
    Schema.makeFilter(
      ({ slug }) => Schema.is(MonitorSlugSchema)(slug) || { path: ["slug"], issue: "slugInvalid" },
    ),
  ),
)

export type CronMonitorFormValues = typeof cronFormSchema.Encoded & {
  readonly crontab: string
  readonly intervalValue: string
  readonly intervalUnit: IntervalUnit
}

export const cronForm = formDecoder(cronFormSchema)

export const buildCronMonitorPayload = (
  values: CronMonitorFormValues,
  existing?: readonly AlertAction[],
): UpdateCronMonitorInput => {
  const parsed = cronForm.parse(values)
  const schedule: UpdateCronMonitorInput["config"]["schedule"] =
    parsed.scheduleType === "crontab"
      ? { type: "crontab", value: parsed.crontab }
      : { type: "interval", value: parsed.intervalValue, unit: parsed.intervalUnit }
  return {
    name: parsed.name,
    slug: parsed.slug,
    status: parsed.enabled ? "active" : "disabled",
    is_muted: parsed.muted,
    config: {
      schedule,
      timezone: parsed.timezone,
      checkin_margin: parsed.checkinMargin,
      max_runtime: parsed.maxRuntime,
      failure_issue_threshold: parsed.failureThreshold,
      recovery_threshold: parsed.recoveryThreshold,
    },
    alert_actions: buildAlertActions(parsed, values, existing),
  }
}

const parseHeadersText = (raw: string) => {
  const headers: UptimeHeader[] = []
  for (const line of raw.split(/\r?\n/u)) {
    if (line.trim() === "") continue
    const colon = line.indexOf(":")
    if (colon < 1) return Effect.fail(new SchemaIssue.InvalidValue({ message: "headersInvalid" }))
    headers.push([line.slice(0, colon).trim(), line.slice(colon + 1).trim()])
  }
  return Effect.succeed(headers)
}

const uptimeHeadersFieldSchema = Schema.String.pipe(
  Schema.decodeTo(UptimeHeadersSchema, {
    decode: SchemaGetter.transformEffect(parseHeadersText),
    encode: SchemaGetter.transform((headers: readonly UptimeHeader[]) =>
      headers.map(([name, value]) => `${name}: ${value}`).join("\n"),
    ),
  }),
  Schema.catchDecoding(() =>
    Effect.fail(new SchemaIssue.InvalidValue({ message: "headersInvalid" })),
  ),
)

export const formatUptimeHeaders = Schema.encodeSync(uptimeHeadersFieldSchema)

const uptimeThresholdSchema = strictIntForSchema(UptimeThresholdSchema, "uptimeThresholdRange")
const uptimeFormSchema = Schema.Struct({
  ...commonFields,
  url: trimmedFilteredStringSchema((value) => isAlertWebhookUrl(value) || "urlInvalid"),
  method: UptimeHttpMethodSchema,
  intervalSeconds: Schema.FiniteFromString.pipe(Schema.decodeTo(UptimeIntervalSecondsSchema)),
  timeoutMs: strictIntForSchema(UptimeTimeoutMsSchema, "timeoutRange"),
  environment: trimmedFilteredStringSchema(
    (value) => isEnvironmentName(value) || "environmentInvalid",
  ),
  expectedStatus: nullableIntStringSchema(UptimeExpectedStatusSchema, "expectedStatusRange"),
  bodyContains: Schema.Trim,
  headersText: uptimeHeadersFieldSchema,
  body: Schema.String,
  followRedirects: Schema.Boolean,
  downtimeThreshold: uptimeThresholdSchema,
  recoveryThreshold: uptimeThresholdSchema,
}).pipe(
  Schema.decode({
    decode: SchemaGetter.transform((value) =>
      value.method === "GET" || value.method === "HEAD" ? { ...value, body: "" } : value,
    ),
    encode: SchemaGetter.passthrough(),
  }),
  Schema.check(
    actionCountLimit(MAX_MONITOR_ACTIONS),
    Schema.makeFilter(({ method, body }) => {
      const decoded = Schema.decodeResult(UptimeRequestBodySchema)({ method, body })
      if (Result.isSuccess(decoded)) return true
      const issue =
        firstSchemaIssueMessage(decoded.failure.issue) === "UptimeBodyNotAllowed"
          ? "bodyNotAllowed"
          : "bodyTooLarge"
      return { path: ["body"], issue }
    }),
  ),
)

export type UptimeMonitorFormValues = typeof uptimeFormSchema.Encoded
export const uptimeForm = formDecoder(uptimeFormSchema)

export const buildUptimeMonitorPayload = (
  values: UptimeMonitorFormValues,
  existing?: readonly AlertAction[],
): UpdateUptimeMonitorInput => {
  const parsed = uptimeForm.parse(values)
  return {
    name: parsed.name,
    url: parsed.url,
    method: parsed.method,
    headers: parsed.headersText,
    body: parsed.body.length > 0 ? Option.some(parsed.body) : Option.none(),
    interval_seconds: parsed.intervalSeconds,
    timeout_ms: parsed.timeoutMs,
    expected_status: parsed.expectedStatus,
    body_contains:
      parsed.bodyContains.length > 0 ? Option.some(parsed.bodyContains) : Option.none(),
    follow_redirects: parsed.followRedirects,
    environment: parsed.environment,
    status: parsed.enabled ? "active" : "disabled",
    is_muted: parsed.muted,
    downtime_threshold: parsed.downtimeThreshold,
    recovery_threshold: parsed.recoveryThreshold,
    alert_actions: buildAlertActions(parsed, values, existing),
  }
}
