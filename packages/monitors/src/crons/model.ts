import { AlertActionSchema, DeliveryStateSchema } from "@watchpost/alerts"
import { EnvironmentNameSchema, TimestampSchema, TraceIdSchema } from "@watchpost/events/interfaces"
import { MAX_SLUG_LENGTH, ProjectIdSchema } from "@watchpost/projects"
import { Schema } from "effect"

import {
  MAX_MONITOR_ACTIONS,
  MONITOR_STATUS_VALUES,
  MonitorNameSchema,
  MonitorStatusSchema,
  type MonitorStatus,
} from "../shared.ts"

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
export const DEFAULT_TIMEZONE = "UTC"

export const INTERVAL_UNIT_VALUES = ["minute", "hour", "day", "week", "month", "year"] as const
export const IntervalUnitSchema = Schema.Literals(INTERVAL_UNIT_VALUES)
export type IntervalUnit = typeof IntervalUnitSchema.Type

export const CRON_MONITOR_STATUS_VALUES = MONITOR_STATUS_VALUES
export const CronMonitorStatusSchema = MonitorStatusSchema
export type CronMonitorStatus = MonitorStatus

export const CRON_ENV_STATUS_VALUES = ["active", "ok", "error"] as const
export const CronEnvStatusSchema = Schema.Literals(CRON_ENV_STATUS_VALUES)
export type CronEnvStatus = typeof CronEnvStatusSchema.Type

export const CHECKIN_STATUS_VALUES = ["ok", "error", "in_progress", "missed", "timeout"] as const
export const CheckInStatusSchema = Schema.Literals(CHECKIN_STATUS_VALUES)
export type CheckInStatus = typeof CheckInStatusSchema.Type

export const MonitorSlugSchema = Schema.String.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(MAX_SLUG_LENGTH),
  Schema.isPattern(/^[a-z0-9][a-z0-9_-]*$/u),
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
  .annotate({
    identifier: "CronSchedule",
    title: "定时任务计划",
    description: "Crontab 表达式或固定间隔计划",
  })
  .pipe(Schema.toTaggedUnion("type"))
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
}).annotate({
  identifier: "CronMonitorConfig",
  title: "定时任务配置",
  description: "定时任务监控的调度与阈值配置",
})
export type CronMonitorConfig = typeof CronMonitorConfigSchema.Type

export const CronMonitorEnvSchema = Schema.Struct({
  id: CronMonitorEnvIdSchema,
  monitor_id: CronMonitorIdSchema,
  environment: EnvironmentNameSchema,
  status: CronEnvStatusSchema,
  is_muted: Schema.Boolean,
  last_checkin: Schema.OptionFromNullOr(TimestampSchema),
  next_checkin: Schema.OptionFromNullOr(TimestampSchema),
  next_checkin_latest: Schema.OptionFromNullOr(TimestampSchema),
  created_at: TimestampSchema,
}).annotate({
  identifier: "CronMonitorEnv",
  title: "定时任务环境状态",
  description: "定时任务在各环境的签到状态",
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
}).annotate({
  identifier: "CronMonitor",
  title: "定时任务监控",
  description: "定时任务监控及其环境状态",
})
export type CronMonitor = typeof CronMonitorSchema.Type

export const CronCheckInSchema = Schema.Struct({
  id: CronCheckInIdSchema,
  guid: Schema.String,
  project_id: ProjectIdSchema,
  monitor_id: CronMonitorIdSchema,
  monitor_environment_id: CronMonitorEnvIdSchema,
  environment: EnvironmentNameSchema,
  status: CheckInStatusSchema,
  duration_ms: Schema.OptionFromNullOr(Schema.Int),
  expected_time: Schema.OptionFromNullOr(TimestampSchema),
  timeout_at: Schema.OptionFromNullOr(TimestampSchema),
  trace_id: Schema.OptionFromNullOr(TraceIdSchema),
  release: Schema.OptionFromNullOr(Schema.String),
  date_added: TimestampSchema,
  date_updated: TimestampSchema,
}).annotate({
  identifier: "CronCheckIn",
  title: "定时任务签到",
  description: "定时任务的一次签到记录",
})
export type CronCheckIn = typeof CronCheckInSchema.Type

export const CronIncidentSchema = Schema.Struct({
  id: CronIncidentIdSchema,
  project_id: ProjectIdSchema,
  monitor_id: CronMonitorIdSchema,
  monitor_environment_id: CronMonitorEnvIdSchema,
  environment: EnvironmentNameSchema,
  starting_checkin_id: CronCheckInIdSchema,
  resolving_checkin_id: Schema.OptionFromNullOr(CronCheckInIdSchema),
  starting_timestamp: TimestampSchema,
  last_successful_timestamp: Schema.OptionFromNullOr(TimestampSchema),
  resolved_at: Schema.OptionFromNullOr(TimestampSchema),
}).annotate({
  identifier: "CronIncident",
  title: "定时任务故障",
  description: "定时任务的一次故障周期",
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
}).annotate({
  identifier: "CreateCronMonitorInput",
  title: "创建定时任务监控",
  description: "定时任务监控创建载荷",
})
export type CreateCronMonitorInput = typeof CreateCronMonitorInputSchema.Type

export const UpdateCronMonitorInputSchema = Schema.Struct({
  name: MonitorNameSchema,
  slug: MonitorSlugSchema,
  status: CronMonitorStatusSchema,
  is_muted: Schema.Boolean,
  config: CronMonitorConfigSchema,
  alert_actions: Schema.Array(AlertActionSchema).check(Schema.isMaxLength(MAX_MONITOR_ACTIONS)),
}).annotate({
  identifier: "UpdateCronMonitorInput",
  title: "更新定时任务监控",
  description: "定时任务监控更新载荷",
})
export type UpdateCronMonitorInput = typeof UpdateCronMonitorInputSchema.Type

export { AlertActionSchema, DeliveryStateSchema }
