import { AlertActionSchema } from "@watchpost/alerts"
import { EnvironmentNameSchema, TimestampSchema } from "@watchpost/events/interfaces"
import { InvalidError } from "@watchpost/failure"
import { ProjectIdSchema } from "@watchpost/projects"
import { Effect, Option, Result, Schema, SchemaIssue } from "effect"

import {
  MAX_MONITOR_ACTIONS,
  MONITOR_STATUS_VALUES,
  MonitorNameSchema,
  MonitorStatusSchema,
  type MonitorStatus,
} from "../shared.ts"

export const UptimeMonitorIdSchema = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand("UptimeMonitorId"),
)
export type UptimeMonitorId = typeof UptimeMonitorIdSchema.Type

export const UptimeCheckIdSchema = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand("UptimeCheckId"),
)
export type UptimeCheckId = typeof UptimeCheckIdSchema.Type

export const UptimeIncidentIdSchema = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand("UptimeIncidentId"),
)
export type UptimeIncidentId = typeof UptimeIncidentIdSchema.Type

export const UPTIME_HTTP_METHOD_VALUES = [
  "GET",
  "POST",
  "HEAD",
  "PUT",
  "DELETE",
  "PATCH",
  "OPTIONS",
] as const
export const UptimeHttpMethodSchema = Schema.Literals(UPTIME_HTTP_METHOD_VALUES)
export type UptimeHttpMethod = typeof UptimeHttpMethodSchema.Type

export const UPTIME_INTERVAL_SECONDS_VALUES = [60, 300, 600, 1200, 1800, 3600] as const
export const UptimeIntervalSecondsSchema = Schema.Literals(UPTIME_INTERVAL_SECONDS_VALUES)
export type UptimeIntervalSeconds = typeof UptimeIntervalSecondsSchema.Type

export const UPTIME_MONITOR_STATUS_VALUES = MONITOR_STATUS_VALUES
export const UptimeMonitorStatusSchema = MonitorStatusSchema
export type UptimeMonitorStatus = MonitorStatus

export const UPTIME_HEALTH_STATUS_VALUES = ["active", "ok", "failed"] as const
export const UptimeHealthStatusSchema = Schema.Literals(UPTIME_HEALTH_STATUS_VALUES)
export type UptimeHealthStatus = typeof UptimeHealthStatusSchema.Type

export const UPTIME_CHECK_STATUS_VALUES = ["success", "failure"] as const
export const UptimeCheckStatusSchema = Schema.Literals(UPTIME_CHECK_STATUS_VALUES)
export type UptimeCheckStatus = typeof UptimeCheckStatusSchema.Type

export const UPTIME_FAILURE_REASON_VALUES = [
  "timeout",
  "dns_error",
  "connection_error",
  "tls_error",
  "ssrf_blocked",
  "redirect_limit",
  "status_mismatch",
  "body_mismatch",
  "unknown",
] as const
export const UptimeFailureReasonSchema = Schema.Literals(UPTIME_FAILURE_REASON_VALUES)
export type UptimeFailureReason = typeof UptimeFailureReasonSchema.Type

export const MIN_UPTIME_TIMEOUT_MS = 1_000
export const MAX_UPTIME_TIMEOUT_MS = 60_000
export const DEFAULT_UPTIME_TIMEOUT_MS = 10_000
export const DEFAULT_UPTIME_INTERVAL_SECONDS: UptimeIntervalSeconds = 60
export const DEFAULT_UPTIME_DOWNTIME_THRESHOLD = 3
export const DEFAULT_UPTIME_RECOVERY_THRESHOLD = 1
export const MAX_UPTIME_THRESHOLD = 20
export const MAX_UPTIME_URL_LENGTH = 2048
export const MAX_UPTIME_HEADERS = 20
export const MAX_UPTIME_HEADER_NAME_LENGTH = 128
export const MAX_UPTIME_HEADER_VALUE_LENGTH = 1024
export const MAX_UPTIME_BODY_BYTES = 4096
export const MAX_UPTIME_BODY_CONTAINS_LENGTH = 256
export const MAX_UPTIME_RESPONSE_CAPTURE_BYTES = 65_536
export const MAX_UPTIME_ERROR_MESSAGE_LENGTH = 512
export const MAX_UPTIME_REDIRECTS = 5

export const UptimeUrlSchema = Schema.String.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(MAX_UPTIME_URL_LENGTH),
)

const HEADER_NAME_RE = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/u
const HEADER_VALUE_INVALID_RE = /[\r\n]/u
const FORBIDDEN_HEADER_NAMES = new Set([
  "host",
  "content-length",
  "connection",
  "transfer-encoding",
  "keep-alive",
  "upgrade",
])

export const UptimeHeaderNameSchema = Schema.String.check(
  Schema.makeFilter((rawName: string) => {
    const name = rawName.trim()
    return name.length >= 1 &&
      name.length <= MAX_UPTIME_HEADER_NAME_LENGTH &&
      HEADER_NAME_RE.test(name)
      ? true
      : "UptimeHeaderNameInvalid"
  }),
  Schema.makeFilter((rawName: string) => {
    const lowered = rawName.trim().toLowerCase()
    return FORBIDDEN_HEADER_NAMES.has(lowered) || lowered.startsWith("proxy-")
      ? "UptimeHeaderNameForbidden"
      : true
  }),
)

export const UptimeHeaderValueSchema = Schema.String.check(
  Schema.makeFilter((rawValue: string) =>
    rawValue.length <= MAX_UPTIME_HEADER_VALUE_LENGTH ? true : "UptimeHeaderValueTooLong",
  ),
  Schema.makeFilter((rawValue: string) =>
    HEADER_VALUE_INVALID_RE.test(rawValue) ? "UptimeHeaderValueNewline" : true,
  ),
)

export const UptimeHeaderSchema = Schema.Tuple([
  UptimeHeaderNameSchema,
  UptimeHeaderValueSchema,
]).annotate({
  identifier: "UptimeHeader",
  title: "拨测请求头",
  description: "HTTP 拨测使用的请求头条目",
})
export type UptimeHeader = typeof UptimeHeaderSchema.Type

export const UptimeHeadersSchema = Schema.Array(UptimeHeaderSchema).check(
  Schema.isMaxLength(MAX_UPTIME_HEADERS),
)

export const UptimeRequestBodySchema = Schema.Struct({
  method: UptimeHttpMethodSchema,
  body: Schema.String,
}).check(
  Schema.makeFilter(({ method, body }) =>
    body.length > 0 && (method === "GET" || method === "HEAD") ? "UptimeBodyNotAllowed" : true,
  ),
  Schema.makeFilter(({ body }) =>
    new TextEncoder().encode(body).byteLength <= MAX_UPTIME_BODY_BYTES
      ? true
      : "UptimeBodyTooLarge",
  ),
)

export const UptimeTimeoutMsSchema = Schema.Int.check(
  Schema.isGreaterThanOrEqualTo(MIN_UPTIME_TIMEOUT_MS),
  Schema.isLessThanOrEqualTo(MAX_UPTIME_TIMEOUT_MS),
)

export const UptimeExpectedStatusSchema = Schema.Int.check(
  Schema.isGreaterThanOrEqualTo(100),
  Schema.isLessThanOrEqualTo(599),
)

export const UptimeBodyContainsSchema = Schema.String.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(MAX_UPTIME_BODY_CONTAINS_LENGTH),
)

export const UptimeThresholdSchema = Schema.Int.check(
  Schema.isGreaterThanOrEqualTo(1),
  Schema.isLessThanOrEqualTo(MAX_UPTIME_THRESHOLD),
)

export const UptimeMonitorSchema = Schema.Struct({
  id: UptimeMonitorIdSchema,
  project_id: ProjectIdSchema,
  name: MonitorNameSchema,
  url: UptimeUrlSchema,
  method: UptimeHttpMethodSchema,
  headers: Schema.Array(UptimeHeaderSchema),
  body: Schema.OptionFromNullOr(Schema.String),
  interval_seconds: UptimeIntervalSecondsSchema,
  timeout_ms: UptimeTimeoutMsSchema,
  expected_status: Schema.OptionFromNullOr(UptimeExpectedStatusSchema),
  body_contains: Schema.OptionFromNullOr(UptimeBodyContainsSchema),
  follow_redirects: Schema.Boolean,
  environment: EnvironmentNameSchema,
  status: UptimeMonitorStatusSchema,
  uptime_status: UptimeHealthStatusSchema,
  is_muted: Schema.Boolean,
  downtime_threshold: UptimeThresholdSchema,
  recovery_threshold: UptimeThresholdSchema,
  alert_actions: Schema.Array(AlertActionSchema),
  last_check_at: Schema.OptionFromNullOr(TimestampSchema),
  next_check_at: Schema.OptionFromNullOr(TimestampSchema),
  last_status_code: Schema.OptionFromNullOr(Schema.Int),
  last_duration_ms: Schema.OptionFromNullOr(Schema.Int),
  created_at: TimestampSchema,
  updated_at: TimestampSchema,
}).annotate({
  identifier: "UptimeMonitor",
  title: "HTTP 拨测监控",
  description: "HTTP 拨测监控及其健康状态",
})
export type UptimeMonitor = typeof UptimeMonitorSchema.Type

export const UptimeCheckSchema = Schema.Struct({
  id: UptimeCheckIdSchema,
  project_id: ProjectIdSchema,
  monitor_id: UptimeMonitorIdSchema,
  status: UptimeCheckStatusSchema,
  reason: Schema.OptionFromNullOr(UptimeFailureReasonSchema),
  http_status_code: Schema.OptionFromNullOr(Schema.Int),
  duration_ms: Schema.Int,
  error_message: Schema.OptionFromNullOr(Schema.String),
  checked_at: TimestampSchema,
}).annotate({
  identifier: "UptimeCheck",
  title: "拨测检查",
  description: "HTTP 拨测的一次检查结果",
})
export type UptimeCheck = typeof UptimeCheckSchema.Type

export const UptimeIncidentSchema = Schema.Struct({
  id: UptimeIncidentIdSchema,
  project_id: ProjectIdSchema,
  monitor_id: UptimeMonitorIdSchema,
  starting_check_id: UptimeCheckIdSchema,
  resolving_check_id: Schema.OptionFromNullOr(UptimeCheckIdSchema),
  starting_timestamp: TimestampSchema,
  last_successful_timestamp: Schema.OptionFromNullOr(TimestampSchema),
  resolved_at: Schema.OptionFromNullOr(TimestampSchema),
}).annotate({
  identifier: "UptimeIncident",
  title: "拨测故障",
  description: "HTTP 拨测的一次故障周期",
})
export type UptimeIncident = typeof UptimeIncidentSchema.Type

export const CreateUptimeMonitorInputSchema = Schema.Struct({
  name: MonitorNameSchema,
  url: UptimeUrlSchema,
  method: Schema.optionalKey(UptimeHttpMethodSchema),
  headers: Schema.optionalKey(UptimeHeadersSchema),
  body: Schema.OptionFromNullOr(Schema.String),
  interval_seconds: Schema.optionalKey(UptimeIntervalSecondsSchema),
  timeout_ms: Schema.optionalKey(UptimeTimeoutMsSchema),
  expected_status: Schema.OptionFromNullOr(UptimeExpectedStatusSchema),
  body_contains: Schema.OptionFromNullOr(UptimeBodyContainsSchema),
  follow_redirects: Schema.optionalKey(Schema.Boolean),
  environment: Schema.optionalKey(EnvironmentNameSchema),
  status: Schema.optionalKey(UptimeMonitorStatusSchema),
  is_muted: Schema.optionalKey(Schema.Boolean),
  downtime_threshold: Schema.optionalKey(UptimeThresholdSchema),
  recovery_threshold: Schema.optionalKey(UptimeThresholdSchema),
  alert_actions: Schema.optionalKey(
    Schema.Array(AlertActionSchema).check(Schema.isMaxLength(MAX_MONITOR_ACTIONS)),
  ),
}).annotate({
  identifier: "CreateUptimeMonitorInput",
  title: "创建 HTTP 拨测监控",
  description: "HTTP 拨测监控创建载荷",
})
export type CreateUptimeMonitorInput = typeof CreateUptimeMonitorInputSchema.Type

export const UpdateUptimeMonitorInputSchema = Schema.Struct({
  name: MonitorNameSchema,
  url: UptimeUrlSchema,
  method: UptimeHttpMethodSchema,
  headers: UptimeHeadersSchema,
  body: Schema.OptionFromNullOr(Schema.String),
  interval_seconds: UptimeIntervalSecondsSchema,
  timeout_ms: UptimeTimeoutMsSchema,
  expected_status: Schema.OptionFromNullOr(UptimeExpectedStatusSchema),
  body_contains: Schema.OptionFromNullOr(UptimeBodyContainsSchema),
  follow_redirects: Schema.Boolean,
  environment: EnvironmentNameSchema,
  status: UptimeMonitorStatusSchema,
  is_muted: Schema.Boolean,
  downtime_threshold: UptimeThresholdSchema,
  recovery_threshold: UptimeThresholdSchema,
  alert_actions: Schema.Array(AlertActionSchema).check(Schema.isMaxLength(MAX_MONITOR_ACTIONS)),
}).annotate({
  identifier: "UpdateUptimeMonitorInput",
  title: "更新 HTTP 拨测监控",
  description: "HTTP 拨测监控更新载荷",
})
export type UpdateUptimeMonitorInput = typeof UpdateUptimeMonitorInputSchema.Type

export const isValidUptimeHeaderName = Schema.is(UptimeHeaderNameSchema)

const issueMessageFormatter = SchemaIssue.makeFormatterStandardSchemaV1({
  leafHook: () => "",
  checkHook: (issue) =>
    issue.issue._tag === "InvalidValue" ? issue.issue.annotations?.message : undefined,
})

const firstSchemaIssueMessage = (issue: SchemaIssue.Issue): string | undefined =>
  issueMessageFormatter(issue).issues.find((entry) => entry.message.length > 0)?.message

const headerErrorDetail = (issue: SchemaIssue.Issue, rawName: string): string => {
  const name = rawName.trim()
  const message = firstSchemaIssueMessage(issue)
  if (message === "UptimeHeaderNameForbidden") return `不允许设置受限请求头: ${name}`
  if (message === "UptimeHeaderValueNewline") return `请求头 ${name} 的值不能包含换行符`
  if (message === "UptimeHeaderValueTooLong") {
    return `请求头 ${name} 的值不能超过 ${MAX_UPTIME_HEADER_VALUE_LENGTH} 字符`
  }
  return `请求头名称无效: ${rawName}`
}

const bodyErrorDetail = (issue: SchemaIssue.Issue, method: UptimeHttpMethod): string =>
  firstSchemaIssueMessage(issue) === "UptimeBodyNotAllowed"
    ? `${method} 请求不能携带请求体`
    : `请求体不能超过 ${MAX_UPTIME_BODY_BYTES} 字节`

const decodeUptimeHeader = Schema.decodeUnknownEffect(UptimeHeaderSchema)
const decodeUptimeRequestBody = Schema.decodeUnknownEffect(UptimeRequestBodySchema)

export const validateUptimeRequest = (input: {
  readonly method: UptimeHttpMethod
  readonly headers: readonly UptimeHeader[]
  readonly body: Option.Option<string>
}): Effect.Effect<
  {
    readonly headers: readonly UptimeHeader[]
    readonly body: Option.Option<string>
  },
  InvalidError
> =>
  Effect.gen(function* () {
    const normalizedHeaders: UptimeHeader[] = []
    for (const [rawName, rawValue] of input.headers) {
      const decoded = yield* Effect.result(decodeUptimeHeader([rawName, rawValue]))
      if (Result.isFailure(decoded)) {
        return yield* new InvalidError({
          detail: headerErrorDetail(decoded.failure.issue, rawName),
        })
      }
      normalizedHeaders.push([rawName.trim(), rawValue])
    }

    const body = Option.filter(input.body, (value) => value.length > 0)
    const bodyCheck = yield* Effect.result(
      decodeUptimeRequestBody({
        method: input.method,
        body: Option.getOrElse(body, () => ""),
      }),
    )
    if (Result.isFailure(bodyCheck)) {
      return yield* new InvalidError({
        detail: bodyErrorDetail(bodyCheck.failure.issue, input.method),
      })
    }

    return { headers: normalizedHeaders, body }
  })

export const isExpectedUptimeStatus = (
  actualStatus: number,
  expectedStatus: Option.Option<number>,
): boolean =>
  Option.match(expectedStatus, {
    onNone: () => actualStatus >= 200 && actualStatus < 300,
    onSome: (expected) => actualStatus === expected,
  })
