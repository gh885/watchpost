import { MAX_SLUG_LENGTH, ProjectIdSchema } from "@watchpost/projects"
import { ByteSize, Schema, SchemaIssue } from "effect"

export { MAX_SLUG_LENGTH }
export {
  CheckInMonitorConfigSchema,
  CheckInMonitorScheduleSchema,
  type CheckInMonitorConfig,
  type CheckInMonitorSchedule,
} from "./monitor-config.ts"
export {
  PERFORMANCE_PROBLEM_TYPE_VALUES,
  PerformanceProblemEvidenceDataSchema,
  PerformanceProblemEvidenceDisplaySchema,
  PerformanceProblemTypeSchema,
  type PerformanceProblemEvidenceData,
  type PerformanceProblemEvidenceDisplay,
  type PerformanceProblemType,
} from "./performance-problem.ts"

const issueMessageFormatter = SchemaIssue.makeFormatterStandardSchemaV1({
  leafHook: () => "",
  checkHook: (issue) =>
    issue.issue._tag === "InvalidValue" ? issue.issue.annotations?.message : undefined,
})

export const firstSchemaIssueMessage = (issue: SchemaIssue.Issue): string | undefined =>
  issueMessageFormatter(issue).issues.find((entry) => entry.message.length > 0)?.message

export const slugifyMonitorSlug = (raw: string): string =>
  raw
    .trim()
    .toLowerCase()
    .replaceAll(/[^a-z0-9_-]+/gu, "-")
    .replaceAll(/-+/gu, "-")
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/^-+|-+$/gu, "")

export const TRACE_ID_PATTERN = /^[0-9a-f]{32}$/u
export const SPAN_ID_PATTERN = /^[0-9a-f]{16}$/u

export const MAX_FUTURE_SECONDS = 60
export const MAX_ENVIRONMENT_LENGTH = 64
export const MAX_EMAIL_LENGTH = 254
export const MAX_RELEASE_VERSION_LENGTH = 250

const EMAIL_PATTERN = /^[^\s@<>(),;:\\"[\]]+@[^\s@<>(),;:\\"[\]]+\.[^\s@<>(),;:\\"[\]]+$/u
const ENVIRONMENT_NAME_PATTERN = /^\S(?:[^\r\n]*\S)?$/u

export const EmailSchema = Schema.String.check(
  Schema.isMinLength(3),
  Schema.isMaxLength(MAX_EMAIL_LENGTH),
  Schema.isPattern(EMAIL_PATTERN),
).annotate({ identifier: "Email", title: "邮箱地址", description: "经过格式校验的邮箱地址" })
export const isEmail = Schema.is(EmailSchema)

export const EnvironmentNameSchema = Schema.String.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(MAX_ENVIRONMENT_LENGTH),
  Schema.isPattern(ENVIRONMENT_NAME_PATTERN),
).annotate({ identifier: "EnvironmentName", title: "环境名称", description: "部署环境标识" })
export const isEnvironmentName = Schema.is(EnvironmentNameSchema)

export const DEFAULT_ATTACHMENT_TYPE = "event.attachment"
export const DEFAULT_ATTACHMENT_NAME = "attachment"
export const MAX_ATTACHMENT_BYTES = Number(ByteSize.mebibytes(10))

export const MAX_FEEDBACK_MESSAGE_LENGTH = 4096
export const MAX_FEEDBACK_NAME_LENGTH = 128
export const MAX_FEEDBACK_URL_LENGTH = 2048

export const TraceIdSchema = Schema.String.check(Schema.isPattern(TRACE_ID_PATTERN))
  .pipe(Schema.brand("TraceId"))
  .annotate({
    identifier: "TraceId",
    title: "Trace ID",
    description: "32 位小写十六进制 Trace 标识",
  })
export type TraceId = typeof TraceIdSchema.Type

export const SpanIdSchema = Schema.String.check(Schema.isPattern(SPAN_ID_PATTERN))
  .pipe(Schema.brand("SpanId"))
  .annotate({ identifier: "SpanId", title: "Span ID", description: "16 位小写十六进制 Span 标识" })
export type SpanId = typeof SpanIdSchema.Type

export const TimestampSchema = Schema.Finite.check(
  Schema.isBetween({ minimum: 0, maximum: 253402300799 }),
).annotate({ identifier: "Timestamp", title: "时间戳", description: "Unix 秒级时间戳" })
export type Timestamp = typeof TimestampSchema.Type

export const TraceContextSchema = Schema.Struct({
  trace_id: Schema.optionalKey(Schema.String),
  span_id: Schema.optionalKey(Schema.String),
  parent_span_id: Schema.optionalKey(Schema.String),
  op: Schema.optionalKey(Schema.String),
  status: Schema.optionalKey(Schema.String),
}).annotate({
  identifier: "TraceContext",
  title: "追踪上下文",
  description: "事件关联的 Trace 上下文",
})
export type TraceContext = typeof TraceContextSchema.Type

export const ContextsSchema = Schema.Struct({
  trace: Schema.optionalKey(TraceContextSchema),
}).annotate({ identifier: "Contexts", title: "事件上下文", description: "事件携带的上下文集合" })
export type Contexts = typeof ContextsSchema.Type

export const SpanSchema = Schema.Struct({
  span_id: Schema.String,
  trace_id: Schema.optionalKey(Schema.String),
  parent_span_id: Schema.optionalKey(Schema.String),
  op: Schema.optionalKey(Schema.String),
  description: Schema.optionalKey(Schema.String),
  start_timestamp: TimestampSchema,
  timestamp: TimestampSchema,
  status: Schema.optionalKey(Schema.String),
  tags: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
}).annotate({ identifier: "Span", title: "Span", description: "性能事务中的单个 Span" })
export type Span = typeof SpanSchema.Type

export const FrameSchema = Schema.Struct({
  filename: Schema.optionalKey(Schema.String),
  abs_path: Schema.optionalKey(Schema.String),
  function: Schema.optionalKey(Schema.String),
  raw_function: Schema.optionalKey(Schema.String),
  module: Schema.optionalKey(Schema.String),
  package: Schema.optionalKey(Schema.String),
  platform: Schema.optionalKey(Schema.String),
  lineno: Schema.optionalKey(Schema.Int),
  colno: Schema.optionalKey(Schema.Int),
  in_app: Schema.optionalKey(Schema.Boolean),
  symbolicated: Schema.optionalKey(Schema.Boolean),
  vars: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
  context_line: Schema.optionalKey(Schema.String),
  pre_context: Schema.optionalKey(Schema.Array(Schema.String)),
  post_context: Schema.optionalKey(Schema.Array(Schema.String)),
}).annotate({ identifier: "Frame", title: "栈帧", description: "堆栈跟踪中的单个调用栈帧" })
export type Frame = typeof FrameSchema.Type

export const StacktraceSchema = Schema.Struct({ frames: Schema.Array(FrameSchema) }).annotate({
  identifier: "Stacktrace",
  title: "堆栈跟踪",
  description: "按调用顺序排列的栈帧列表",
})
export type Stacktrace = typeof StacktraceSchema.Type

export const MechanismSchema = Schema.Struct({
  type: Schema.optionalKey(Schema.String),
  handled: Schema.optionalKey(Schema.Boolean),
  source: Schema.optionalKey(Schema.String),
  synthetic: Schema.optionalKey(Schema.Boolean),
  description: Schema.optionalKey(Schema.String),
  exception_id: Schema.optionalKey(Schema.Int),
  parent_id: Schema.optionalKey(Schema.Int),
  data: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
}).annotate({ identifier: "Mechanism", title: "异常机制", description: "异常的产生与处理机制" })
export type Mechanism = typeof MechanismSchema.Type

export const ExceptionValueSchema = Schema.Struct({
  type: Schema.optionalKey(Schema.String),
  value: Schema.optionalKey(Schema.String),
  mechanism: Schema.optionalKey(MechanismSchema),
  stacktrace: Schema.optionalKey(StacktraceSchema),
  raw_stacktrace: Schema.optionalKey(StacktraceSchema),
}).annotate({ identifier: "ExceptionValue", title: "异常值", description: "单个异常类型与堆栈" })
export type ExceptionValue = typeof ExceptionValueSchema.Type

export const ExceptionSchema = Schema.Struct({
  values: Schema.Array(ExceptionValueSchema),
}).annotate({
  identifier: "Exception",
  title: "异常",
  description: "异常的链式值列表",
})
export type Exception = typeof ExceptionSchema.Type

export const RAW_EVENT_VERSION = "1"
export const GROUPING_STRATEGY = "stacktrace:2026-12-03"
export const GROUPING_SOURCE_VALUES = ["default", "custom", "hybrid"] as const
export const GroupingSourceSchema = Schema.Literals(GROUPING_SOURCE_VALUES)
export type GroupingSource = typeof GroupingSourceSchema.Type

export const LocationSchema = Schema.Struct({
  filename: Schema.optionalKey(Schema.String),
  function: Schema.optionalKey(Schema.String),
  lineno: Schema.optionalKey(Schema.Int),
}).annotate({ identifier: "Location", title: "代码位置", description: "错误发生的代码位置" })
export type Location = typeof LocationSchema.Type

export const MessageSchema = Schema.Struct({
  template: Schema.optionalKey(Schema.String),
  formatted: Schema.optionalKey(Schema.String),
  params: Schema.optionalKey(Schema.Array(Schema.Unknown)),
}).annotate({ identifier: "Message", title: "消息", description: "事件的结构化消息" })
export type Message = typeof MessageSchema.Type

export const RawEventSchema = Schema.Record(Schema.String, Schema.Unknown)
export type RawEvent = typeof RawEventSchema.Type

export const EventIdSchema = Schema.String.check(Schema.isPattern(TRACE_ID_PATTERN))
  .pipe(Schema.brand("EventId"))
  .annotate({ identifier: "EventId", title: "Event ID", description: "32 位小写十六进制事件标识" })
export type EventId = typeof EventIdSchema.Type

export const LEVEL_VALUES = ["fatal", "error", "warning", "info", "debug"] as const
export const LevelSchema = Schema.Literals(LEVEL_VALUES)
export type Level = typeof LevelSchema.Type

export const EVENT_TYPE_VALUES = ["error", "transaction", "generic"] as const
export const EventTypeSchema = Schema.Literals(EVENT_TYPE_VALUES)
export type EventType = typeof EventTypeSchema.Type

export const UserSchema = Schema.Struct({
  id: Schema.optionalKey(Schema.String),
  username: Schema.optionalKey(Schema.String),
  email: Schema.optionalKey(Schema.String),
  ip_address: Schema.optionalKey(Schema.String),
}).annotate({ identifier: "User", title: "用户", description: "事件关联的用户信息" })
export type User = typeof UserSchema.Type

export const EventSchema = Schema.Struct({
  type: EventTypeSchema,
  event_id: EventIdSchema,
  timestamp: TimestampSchema,
  level: Schema.optionalKey(LevelSchema),
  platform: Schema.optionalKey(Schema.String),
  environment: Schema.optionalKey(Schema.String),
  release: Schema.optionalKey(Schema.String),
  message: Schema.optionalKey(MessageSchema),
  exception: Schema.optionalKey(ExceptionSchema),
  contexts: Schema.optionalKey(ContextsSchema),
  transaction: Schema.optionalKey(Schema.String),
  start_timestamp: Schema.optionalKey(TimestampSchema),
  spans: Schema.optionalKey(Schema.Array(SpanSchema)),
  measurements: Schema.optionalKey(Schema.Record(Schema.String, Schema.Finite)),
  user: Schema.optionalKey(UserSchema),
  fingerprint: Schema.optionalKey(Schema.Array(Schema.String)),
}).annotate({ identifier: "Event", title: "事件", description: "归一化后的事件投影" })
export type Event = typeof EventSchema.Type

export const ProjectEventSchema = Schema.Struct({
  project_id: ProjectIdSchema,
  event: EventSchema,
  raw: RawEventSchema,
}).annotate({
  identifier: "ProjectEvent",
  title: "项目事件",
  description: "项目事件投影与原始载荷",
})
export type ProjectEvent = typeof ProjectEventSchema.Type
