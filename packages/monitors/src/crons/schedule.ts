import type { CheckInMonitorConfig } from "@watchpost/events/interfaces"
import { Cron, DateTime, Duration, Option, Result } from "effect"

import {
  DEFAULT_CHECKIN_MARGIN_MINUTES,
  DEFAULT_FAILURE_THRESHOLD,
  DEFAULT_MAX_RUNTIME_MINUTES,
  DEFAULT_RECOVERY_THRESHOLD,
  DEFAULT_TIMEZONE,
  INTERVAL_UNIT_VALUES,
  MAX_CHECKIN_MARGIN_MINUTES,
  MAX_RUNTIME_MINUTES,
  MAX_THRESHOLD,
  type CronMonitorConfig,
  type CronSchedule,
  type IntervalUnit,
} from "./model.ts"

const NONSTANDARD_CRONTAB_SCHEDULES: Readonly<Record<string, string>> = {
  "@yearly": "0 0 1 1 *",
  "@annually": "0 0 1 1 *",
  "@monthly": "0 0 1 * *",
  "@weekly": "0 0 * * 0",
  "@daily": "0 0 * * *",
  "@hourly": "0 * * * *",
}

const MINUTE_SECONDS = Duration.toSeconds(Duration.minutes(1))

const FIXED_INTERVAL_SECONDS: Readonly<Partial<Record<IntervalUnit, number>>> = {
  minute: MINUTE_SECONDS,
  hour: Duration.toSeconds(Duration.hours(1)),
  day: Duration.toSeconds(Duration.days(1)),
  week: Duration.toSeconds(Duration.weeks(1)),
}

const floorToMinute = (epochSeconds: number): number =>
  Math.floor(epochSeconds / MINUTE_SECONDS) * MINUTE_SECONDS

export type ParsedCronSchedule =
  | { readonly type: "crontab"; readonly value: string; readonly cron: Cron.Cron }
  | { readonly type: "interval"; readonly value: number; readonly unit: IntervalUnit }

export type ParsedCronMonitorConfig = {
  readonly normalized: CronMonitorConfig
  readonly zone: DateTime.TimeZone
  readonly schedule: ParsedCronSchedule
}

export const normalizeCrontabExpression = (raw: string): Option.Option<string> => {
  const collapsed = raw.trim().replaceAll(/\s+/gu, " ")
  if (collapsed.length === 0) return Option.none()
  const expanded = collapsed.startsWith("@")
    ? NONSTANDARD_CRONTAB_SCHEDULES[collapsed.toLowerCase()]
    : collapsed
  if (expanded === undefined) return Option.none()
  if (expanded.split(" ").length !== 5) return Option.none()
  return Option.some(expanded)
}

const parseSchedule = (
  schedule: CronSchedule,
  zone: DateTime.TimeZone,
): Result.Result<ParsedCronSchedule, string> => {
  if (schedule.type === "crontab") {
    const normalized = normalizeCrontabExpression(schedule.value)
    if (Option.isNone(normalized)) {
      return Result.fail("Crontab 仅支持 5 段标准表达式或 @hourly/@daily/@weekly/@monthly/@yearly")
    }
    const parsed = Cron.parse(normalized.value, zone)
    if (Result.isFailure(parsed)) return Result.fail(`Crontab 表达式无效：${schedule.value}`)
    return Result.succeed({ type: "crontab", value: normalized.value, cron: parsed.success })
  }
  return Result.succeed({
    type: "interval",
    value: schedule.value,
    unit: schedule.unit,
  })
}

const wireSchedule = (schedule: ParsedCronSchedule): CronSchedule =>
  schedule.type === "crontab"
    ? { type: "crontab", value: schedule.value }
    : { type: "interval", value: schedule.value, unit: schedule.unit }

export const parseCronMonitorConfig = (
  raw: CronMonitorConfig,
): Result.Result<ParsedCronMonitorConfig, string> => {
  const timezone = raw.timezone.trim() || DEFAULT_TIMEZONE
  const zone = DateTime.zoneMakeNamed(timezone)
  if (Option.isNone(zone)) return Result.fail(`无效时区：${timezone}`)
  const schedule = parseSchedule(raw.schedule, zone.value)
  if (Result.isFailure(schedule)) return Result.fail(schedule.failure)
  return Result.succeed({
    normalized: { ...raw, timezone, schedule: wireSchedule(schedule.success) },
    zone: zone.value,
    schedule: schedule.success,
  })
}

const addCalendarInterval = (
  epochSeconds: number,
  unit: "month" | "year",
  step: number,
  zone: DateTime.TimeZone,
): number => {
  const instant = DateTime.setZone(DateTime.makeUnsafe(epochSeconds * 1000), zone)
  const shifted =
    unit === "month"
      ? DateTime.add(instant, { months: step })
      : DateTime.add(instant, { years: step })
  return floorToMinute(DateTime.toEpochMillis(shifted) / 1000)
}

export const getNextSchedule = (
  referenceSeconds: number,
  config: ParsedCronMonitorConfig,
): number => {
  const { schedule } = config
  if (schedule.type === "crontab") {
    return floorToMinute(
      Cron.next(schedule.cron, new Date(referenceSeconds * 1000)).getTime() / 1000,
    )
  }

  const fixed = FIXED_INTERVAL_SECONDS[schedule.unit]
  if (fixed !== undefined) {
    return floorToMinute(referenceSeconds + schedule.value * fixed)
  }
  return addCalendarInterval(
    referenceSeconds,
    schedule.unit === "year" ? "year" : "month",
    schedule.value,
    config.zone,
  )
}

export const getPrevSchedule = (
  startSeconds: number,
  referenceSeconds: number,
  config: ParsedCronMonitorConfig,
): number => {
  const { schedule } = config
  if (schedule.type === "crontab") {
    return floorToMinute(
      Cron.prev(schedule.cron, new Date(referenceSeconds * 1000)).getTime() / 1000,
    )
  }

  const fixed = FIXED_INTERVAL_SECONDS[schedule.unit]
  if (fixed !== undefined) {
    const step = schedule.value * fixed
    if (referenceSeconds <= startSeconds) return floorToMinute(startSeconds)
    const steps = Math.floor((referenceSeconds - startSeconds) / step)
    const candidate = startSeconds + steps * step
    return floorToMinute(candidate === referenceSeconds && steps > 0 ? candidate - step : candidate)
  }

  const calendarUnit = schedule.unit === "year" ? "year" : "month"
  let current = floorToMinute(startSeconds)
  for (let i = 0; i < 10_000; i += 1) {
    const next = addCalendarInterval(current, calendarUnit, schedule.value, config.zone)
    if (next >= referenceSeconds) return current
    current = next
  }
  return current
}

export const computeNextCheckin = (
  referenceSeconds: number,
  config: ParsedCronMonitorConfig,
): { readonly nextCheckin: number; readonly nextCheckinLatest: number } => {
  const nextCheckin = getNextSchedule(referenceSeconds, config)
  const marginSeconds = Math.max(1, config.normalized.checkin_margin) * MINUTE_SECONDS
  return { nextCheckin, nextCheckinLatest: nextCheckin + marginSeconds }
}

const isIntervalUnit = (value: string): value is IntervalUnit =>
  (INTERVAL_UNIT_VALUES as readonly string[]).includes(value)

const clampInt = (
  value: Option.Option<number>,
  fallback: number,
  min: number,
  max: number,
): number =>
  Option.match(value, {
    onNone: () => fallback,
    onSome: (n) => Math.min(max, Math.max(min, n)),
  })

export const normalizeUpsertConfig = (
  raw: CheckInMonitorConfig,
  existing: Option.Option<CronMonitorConfig>,
): Result.Result<ParsedCronMonitorConfig, string> => {
  const fallback = Option.getOrUndefined(existing)
  const timezone = Option.getOrElse(raw.timezone, () => fallback?.timezone ?? DEFAULT_TIMEZONE)

  let schedule: CronSchedule
  if (raw.schedule.type === "crontab") {
    schedule = { type: "crontab", value: raw.schedule.value }
  } else {
    if (!isIntervalUnit(raw.schedule.unit) || raw.schedule.value <= 0) {
      return Result.fail("无效的间隔计划")
    }
    schedule = {
      type: "interval",
      value: Math.min(raw.schedule.value, MAX_CHECKIN_MARGIN_MINUTES),
      unit: raw.schedule.unit,
    }
  }

  return parseCronMonitorConfig({
    schedule,
    timezone,
    checkin_margin: clampInt(
      raw.checkin_margin,
      fallback?.checkin_margin ?? DEFAULT_CHECKIN_MARGIN_MINUTES,
      1,
      MAX_CHECKIN_MARGIN_MINUTES,
    ),
    max_runtime: clampInt(
      raw.max_runtime,
      fallback?.max_runtime ?? DEFAULT_MAX_RUNTIME_MINUTES,
      1,
      MAX_RUNTIME_MINUTES,
    ),
    failure_issue_threshold: clampInt(
      raw.failure_issue_threshold,
      fallback?.failure_issue_threshold ?? DEFAULT_FAILURE_THRESHOLD,
      1,
      MAX_THRESHOLD,
    ),
    recovery_threshold: clampInt(
      raw.recovery_threshold,
      fallback?.recovery_threshold ?? DEFAULT_RECOVERY_THRESHOLD,
      1,
      MAX_THRESHOLD,
    ),
  })
}
