import { InvalidError } from "@watchpost/failure"
import { Cron, DateTime, Effect, Option, Result } from "effect"

import {
  DEFAULT_CHECKIN_MARGIN_MINUTES,
  DEFAULT_FAILURE_THRESHOLD,
  DEFAULT_MAX_RUNTIME_MINUTES,
  DEFAULT_RECOVERY_THRESHOLD,
  DEFAULT_TIMEZONE,
  INTERVAL_UNIT_VALUES,
  MAX_CHECKIN_MARGIN_MINUTES,
  MAX_MONITOR_SLUG_LENGTH,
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

const FIXED_INTERVAL_SECONDS: Readonly<Partial<Record<IntervalUnit, number>>> = {
  minute: 60,
  hour: 3600,
  day: 86_400,
  week: 604_800,
}

const MINUTE_SECONDS = 60

const floorToMinute = (epochSeconds: number): number =>
  Math.floor(epochSeconds / MINUTE_SECONDS) * MINUTE_SECONDS

export const slugifyMonitorSlug = (raw: string): string =>
  raw
    .trim()
    .toLowerCase()
    .replaceAll(/[^a-z0-9_-]+/g, "-")
    .replaceAll(/-+/g, "-")
    .slice(0, MAX_MONITOR_SLUG_LENGTH)
    .replace(/^-+|-+$/g, "")

export const normalizeCrontabExpression = (raw: string): Option.Option<string> => {
  const collapsed = raw.trim().replaceAll(/\s+/g, " ")
  if (collapsed.length === 0) return Option.none()
  const expanded = collapsed.startsWith("@")
    ? NONSTANDARD_CRONTAB_SCHEDULES[collapsed.toLowerCase()]
    : collapsed
  if (expanded === undefined) return Option.none()
  if (expanded.split(" ").length !== 5) return Option.none()
  return Option.some(expanded)
}

export const isValidTimezone = (tz: string): boolean => Option.isSome(DateTime.zoneMakeNamed(tz))

export const validateCronMonitorConfig = Effect.fnUntraced(function* (
  config: CronMonitorConfig,
): Effect.fn.Return<CronMonitorConfig, InvalidError> {
  const timezone = config.timezone.trim() || DEFAULT_TIMEZONE
  const zone = DateTime.zoneMakeNamed(timezone)
  if (Option.isNone(zone)) {
    return yield* new InvalidError({ detail: `无效时区：${timezone}` })
  }

  if (config.schedule.type === "crontab") {
    const normalized = normalizeCrontabExpression(config.schedule.value)
    if (Option.isNone(normalized)) {
      return yield* new InvalidError({
        detail: "Crontab 仅支持 5 段标准表达式或 @hourly/@daily/@weekly/@monthly/@yearly",
      })
    }
    const parsed = Cron.parse(normalized.value, zone.value)
    if (Result.isFailure(parsed)) {
      return yield* new InvalidError({ detail: `Crontab 表达式无效：${config.schedule.value}` })
    }
    return {
      ...config,
      timezone,
      schedule: { type: "crontab", value: normalized.value },
    }
  }

  return { ...config, timezone }
})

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

const parseZoneOrUtc = (timezone: string): DateTime.TimeZone =>
  Option.getOrElse(DateTime.zoneMakeNamed(timezone), () => DateTime.zoneMakeNamedUnsafe("UTC"))

const evaluateCrontab = (
  expr: string,
  zone: DateTime.TimeZone,
  referenceSeconds: number,
  direction: "next" | "prev",
): number => {
  const parsed = Cron.parse(expr, zone)
  if (Result.isSuccess(parsed)) {
    const fn = direction === "next" ? Cron.next : Cron.prev
    return floorToMinute(fn(parsed.success, new Date(referenceSeconds * 1000)).getTime() / 1000)
  }
  return floorToMinute(referenceSeconds) + (direction === "next" ? MINUTE_SECONDS : 0)
}

export const getNextSchedule = (
  referenceSeconds: number,
  schedule: CronSchedule,
  timezone: string,
): number => {
  const zone = parseZoneOrUtc(timezone)
  if (schedule.type === "crontab") {
    return evaluateCrontab(schedule.value, zone, referenceSeconds, "next")
  }

  const fixed = FIXED_INTERVAL_SECONDS[schedule.unit]
  if (fixed !== undefined) {
    return floorToMinute(referenceSeconds + schedule.value * fixed)
  }
  return addCalendarInterval(
    referenceSeconds,
    schedule.unit === "year" ? "year" : "month",
    schedule.value,
    zone,
  )
}

export const getPrevSchedule = (
  startSeconds: number,
  referenceSeconds: number,
  schedule: CronSchedule,
  timezone: string,
): number => {
  const zone = parseZoneOrUtc(timezone)
  if (schedule.type === "crontab") {
    return evaluateCrontab(schedule.value, zone, referenceSeconds, "prev")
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
    const next = addCalendarInterval(current, calendarUnit, schedule.value, zone)
    if (next >= referenceSeconds) return current
    current = next
  }
  return current
}

export const computeNextCheckin = (
  referenceSeconds: number,
  config: CronMonitorConfig,
): { readonly nextCheckin: number; readonly nextCheckinLatest: number } => {
  const nextCheckin = getNextSchedule(referenceSeconds, config.schedule, config.timezone)
  const marginSeconds = Math.max(1, config.checkin_margin) * MINUTE_SECONDS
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

export type UpsertConfigPayload = {
  readonly schedule:
    | { readonly type: "crontab"; readonly value: string }
    | { readonly type: "interval"; readonly value: number; readonly unit: string }
  readonly checkin_margin: Option.Option<number>
  readonly max_runtime: Option.Option<number>
  readonly timezone: Option.Option<string>
  readonly failure_issue_threshold: Option.Option<number>
  readonly recovery_threshold: Option.Option<number>
}

export const normalizeUpsertConfig = (
  raw: UpsertConfigPayload,
  existing: Option.Option<CronMonitorConfig>,
): Option.Option<CronMonitorConfig> => {
  const fallback = Option.getOrUndefined(existing)
  const timezone = Option.getOrElse(raw.timezone, () => fallback?.timezone ?? DEFAULT_TIMEZONE)
  const zone = DateTime.zoneMakeNamed(timezone)
  if (Option.isNone(zone)) return Option.none()

  let schedule: CronSchedule
  if (raw.schedule.type === "crontab") {
    const normalized = normalizeCrontabExpression(raw.schedule.value)
    if (Option.isNone(normalized)) return Option.none()
    if (Result.isFailure(Cron.parse(normalized.value, zone.value))) return Option.none()
    schedule = { type: "crontab", value: normalized.value }
  } else {
    if (!isIntervalUnit(raw.schedule.unit) || raw.schedule.value <= 0) return Option.none()
    schedule = {
      type: "interval",
      value: Math.min(raw.schedule.value, MAX_CHECKIN_MARGIN_MINUTES),
      unit: raw.schedule.unit,
    }
  }

  return Option.some({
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
