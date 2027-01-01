import { MAX_SLUG_LENGTH } from "@watchpost/projects"
import { Schema } from "effect"

export const slugifyMonitorSlug = (raw: string): string =>
  raw
    .trim()
    .toLowerCase()
    .replaceAll(/[^a-z0-9_-]+/gu, "-")
    .replaceAll(/-+/gu, "-")
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/^-+|-+$/gu, "")

export const CheckInMonitorScheduleSchema = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("crontab"),
    value: Schema.String,
  }),
  Schema.Struct({
    type: Schema.Literal("interval"),
    value: Schema.Int,
    unit: Schema.String,
  }),
]).pipe(Schema.toTaggedUnion("type"))
export type CheckInMonitorSchedule = typeof CheckInMonitorScheduleSchema.Type

export const CheckInMonitorConfigSchema = Schema.Struct({
  schedule: CheckInMonitorScheduleSchema,
  checkin_margin: Schema.OptionFromNullOr(Schema.Int),
  max_runtime: Schema.OptionFromNullOr(Schema.Int),
  timezone: Schema.OptionFromNullOr(Schema.String),
  failure_issue_threshold: Schema.OptionFromNullOr(Schema.Int),
  recovery_threshold: Schema.OptionFromNullOr(Schema.Int),
})
export type CheckInMonitorConfig = typeof CheckInMonitorConfigSchema.Type
