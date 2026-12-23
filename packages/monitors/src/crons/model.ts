import { AlertActionSchema, DeliveryStateSchema } from "@watchpost/alerts"
import { TimestampSchema, TraceIdSchema } from "@watchpost/events/interfaces"
import { ProjectIdSchema } from "@watchpost/projects"
import { Schema } from "effect"

export const CronMonitorIdSchema = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand("CronMonitorId"),
)
export type CronMonitorId = typeof CronMonitorIdSchema.Type

export const CronMonitorEnvIdSchema = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand("CronMonitorEnvId"),
)
export type CronMonitorEnvId = typeof CronMonitorEnvIdSchema.Type

export const CronCheckInIdSchema = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand("CronCheckInId"),
)
export type CronCheckInId = typeof CronCheckInIdSchema.Type

export const CronIncidentIdSchema = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand("CronIncidentId"),
)
export type CronIncidentId = typeof CronIncidentIdSchema.Type

export const DEFAULT_CHECKIN_MARGIN_MINUTES = 1
export const MAX_CHECKIN_MARGIN_MINUTES = 40_320
export const DEFAULT_MAX_RUNTIME_MINUTES = 30
export const MAX_RUNTIME_MINUTES = 10_080
export const DEFAULT_FAILURE_THRESHOLD = 1
export const DEFAULT_RECOVERY_THRESHOLD = 1
export const MAX_THRESHOLD = 720
export const DEFAULT_MONITOR_ENVIRONMENT = "production"
export const DEFAULT_TIMEZONE = "UTC"
export const MAX_MONITOR_NAME_LENGTH = 128
export const MAX_MONITOR_SLUG_LENGTH = 50
export const MAX_MONITOR_ENV_LENGTH = 64
export const MAX_MONITOR_ACTIONS = 20

export const INTERVAL_UNIT_VALUES = ["minute", "hour", "day", "week", "month", "year"] as const
export const IntervalUnitSchema = Schema.Literals(INTERVAL_UNIT_VALUES)
export type IntervalUnit = typeof IntervalUnitSchema.Type

export const CRON_MONITOR_STATUS_VALUES = ["active", "disabled"] as const
export const CronMonitorStatusSchema = Schema.Literals(CRON_MONITOR_STATUS_VALUES)
export type CronMonitorStatus = typeof CronMonitorStatusSchema.Type

export const CRON_ENV_STATUS_VALUES = ["active", "ok", "error"] as const
export const CronEnvStatusSchema = Schema.Literals(CRON_ENV_STATUS_VALUES)
export type CronEnvStatus = typeof CronEnvStatusSchema.Type

export const CHECKIN_STATUS_VALUES = ["ok", "error", "in_progress", "missed", "timeout"] as const
export const CheckInStatusSchema = Schema.Literals(CHECKIN_STATUS_VALUES)
export type CheckInStatus = typeof CheckInStatusSchema.Type

export const MonitorNameSchema = Schema.String.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(MAX_MONITOR_NAME_LENGTH),
)

export const MonitorSlugSchema = Schema.String.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(MAX_MONITOR_SLUG_LENGTH),
  Schema.isPattern(/^[a-z0-9][a-z0-9_-]*$/u),
)

export const MonitorEnvironmentNameSchema = Schema.String.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(MAX_MONITOR_ENV_LENGTH),
  Schema.isPattern(/^\S(?:[^\r\n]*\S)?$/u),
)

export const CronScheduleSchema = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("crontab"),
    value: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(128)),
  }),
  Schema.Struct({
    type: Schema.Literal("interval"),
    value: Schema.Int.check(
      Schema.isGreaterThan(0),
      Schema.isLessThanOrEqualTo(MAX_CHECKIN_MARGIN_MINUTES),
    ),
    unit: IntervalUnitSchema,
  }),
])
export type CronSchedule = typeof CronScheduleSchema.Type

export const CheckinMarginSchema = Schema.Int.check(
  Schema.isGreaterThanOrEqualTo(1),
  Schema.isLessThanOrEqualTo(MAX_CHECKIN_MARGIN_MINUTES),
)

export const MaxRuntimeSchema = Schema.Int.check(
  Schema.isGreaterThanOrEqualTo(1),
  Schema.isLessThanOrEqualTo(MAX_RUNTIME_MINUTES),
)

export const ThresholdSchema = Schema.Int.check(
  Schema.isGreaterThanOrEqualTo(1),
  Schema.isLessThanOrEqualTo(MAX_THRESHOLD),
)

export const CronMonitorConfigSchema = Schema.Struct({
  schedule: CronScheduleSchema,
  timezone: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(64)),
  checkin_margin: CheckinMarginSchema,
  max_runtime: MaxRuntimeSchema,
  failure_issue_threshold: ThresholdSchema,
  recovery_threshold: ThresholdSchema,
})
export type CronMonitorConfig = typeof CronMonitorConfigSchema.Type

export const CronMonitorEnvSchema = Schema.Struct({
  id: CronMonitorEnvIdSchema,
  monitor_id: CronMonitorIdSchema,
  environment: MonitorEnvironmentNameSchema,
  status: CronEnvStatusSchema,
  is_muted: Schema.Boolean,
  last_checkin: Schema.OptionFromNullOr(TimestampSchema),
  next_checkin: Schema.OptionFromNullOr(TimestampSchema),
  next_checkin_latest: Schema.OptionFromNullOr(TimestampSchema),
  created_at: TimestampSchema,
})
export type CronMonitorEnv = typeof CronMonitorEnvSchema.Type

export const CronMonitorSchema = Schema.Struct({
  id: CronMonitorIdSchema,
  project_id: ProjectIdSchema,
  slug: MonitorSlugSchema,
  name: MonitorNameSchema,
  status: CronMonitorStatusSchema,
  is_upserting: Schema.Boolean,
  is_muted: Schema.Boolean,
  config: CronMonitorConfigSchema,
  alert_actions: Schema.Array(AlertActionSchema),
  environments: Schema.Array(CronMonitorEnvSchema),
  created_at: TimestampSchema,
  updated_at: TimestampSchema,
})
export type CronMonitor = typeof CronMonitorSchema.Type

export const CronCheckInSchema = Schema.Struct({
  id: CronCheckInIdSchema,
  guid: Schema.String,
  project_id: ProjectIdSchema,
  monitor_id: CronMonitorIdSchema,
  monitor_environment_id: CronMonitorEnvIdSchema,
  environment: MonitorEnvironmentNameSchema,
  status: CheckInStatusSchema,
  duration_ms: Schema.OptionFromNullOr(Schema.Int),
  expected_time: Schema.OptionFromNullOr(TimestampSchema),
  timeout_at: Schema.OptionFromNullOr(TimestampSchema),
  trace_id: Schema.OptionFromNullOr(TraceIdSchema),
  release: Schema.OptionFromNullOr(Schema.String),
  date_added: TimestampSchema,
  date_updated: TimestampSchema,
})
export type CronCheckIn = typeof CronCheckInSchema.Type

export const CronIncidentSchema = Schema.Struct({
  id: CronIncidentIdSchema,
  project_id: ProjectIdSchema,
  monitor_id: CronMonitorIdSchema,
  monitor_environment_id: CronMonitorEnvIdSchema,
  environment: MonitorEnvironmentNameSchema,
  starting_checkin_id: CronCheckInIdSchema,
  resolving_checkin_id: Schema.OptionFromNullOr(CronCheckInIdSchema),
  starting_timestamp: TimestampSchema,
  last_successful_timestamp: Schema.OptionFromNullOr(TimestampSchema),
  resolved_at: Schema.OptionFromNullOr(TimestampSchema),
})
export type CronIncident = typeof CronIncidentSchema.Type

export const CreateCronMonitorInputSchema = Schema.Struct({
  name: MonitorNameSchema,
  slug: Schema.optionalKey(MonitorSlugSchema),
  status: Schema.optionalKey(CronMonitorStatusSchema),
  is_muted: Schema.optionalKey(Schema.Boolean),
  config: CronMonitorConfigSchema,
  alert_actions: Schema.optionalKey(
    Schema.Array(AlertActionSchema).check(Schema.isMaxLength(MAX_MONITOR_ACTIONS)),
  ),
})
export type CreateCronMonitorInput = typeof CreateCronMonitorInputSchema.Type

export const UpdateCronMonitorInputSchema = Schema.Struct({
  name: MonitorNameSchema,
  slug: MonitorSlugSchema,
  status: CronMonitorStatusSchema,
  is_muted: Schema.Boolean,
  config: CronMonitorConfigSchema,
  alert_actions: Schema.Array(AlertActionSchema).check(Schema.isMaxLength(MAX_MONITOR_ACTIONS)),
})
export type UpdateCronMonitorInput = typeof UpdateCronMonitorInputSchema.Type

export const MONITOR_KIND_VALUES = ["cron", "uptime"] as const
export const MonitorKindSchema = Schema.Literals(MONITOR_KIND_VALUES)
export type MonitorKind = typeof MonitorKindSchema.Type

export { AlertActionSchema, DeliveryStateSchema }
