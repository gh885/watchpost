import { TraceIdSchema, type TraceId } from "@watchpost/events/interfaces"
import { Effect, Option, Predicate, Schema } from "effect"

import { decodeUtf8, optionalTrimmed, parseJsonObject } from "./field.ts"
import type { Envelope } from "./parse.ts"

const SLUG_MAX_LENGTH = 50
const ENV_MAX_LENGTH = 64
const RELEASE_MAX_LENGTH = 200
const MAX_DURATION_MS = 7 * 24 * 60 * 60 * 1000
const ZERO_CHECKIN_ID = "00000000000000000000000000000000"
const HEX_32 = /^[0-9a-f]{32}$/

export const CHECKIN_ENVELOPE_STATUS_VALUES = ["ok", "error", "in_progress"] as const
export type CheckInEnvelopeStatus = (typeof CHECKIN_ENVELOPE_STATUS_VALUES)[number]

export const CheckInErrorSchema = Schema.Literals([
  "MalformedPayload",
  "InvalidCheckInId",
  "InvalidMonitorSlug",
  "InvalidStatus",
  "InvalidDuration",
])
export type CheckInErrorCode = typeof CheckInErrorSchema.Type

export class UnreadableCheckIn extends Schema.TaggedError<
  UnreadableCheckIn,
  { readonly brand: unique symbol }
>()("UnreadableCheckIn", {
  reason: CheckInErrorSchema,
}) {}

export type DecodedMonitorSchedule =
  | { readonly type: "crontab"; readonly value: string }
  | { readonly type: "interval"; readonly value: number; readonly unit: string }

export type DecodedMonitorConfig = {
  readonly schedule: DecodedMonitorSchedule
  readonly checkin_margin: Option.Option<number>
  readonly max_runtime: Option.Option<number>
  readonly timezone: Option.Option<string>
  readonly failure_issue_threshold: Option.Option<number>
  readonly recovery_threshold: Option.Option<number>
}

export type DecodedCheckIn = {
  readonly check_in_id: Option.Option<string>
  readonly use_latest: boolean
  readonly monitor_slug: string
  readonly status: CheckInEnvelopeStatus
  readonly environment: Option.Option<string>
  readonly duration_ms: Option.Option<number>
  readonly release: Option.Option<string>
  readonly trace_id: Option.Option<TraceId>
  readonly monitor_config: Option.Option<DecodedMonitorConfig>
}

const decodeStatusOption = Schema.decodeUnknownOption(
  Schema.Literals(CHECKIN_ENVELOPE_STATUS_VALUES),
)
const decodeTraceIdOption = Schema.decodeUnknownOption(TraceIdSchema)

const slugifySlug = (raw: string): string =>
  raw
    .trim()
    .toLowerCase()
    .replaceAll(/[^a-z0-9_-]+/g, "-")
    .replaceAll(/-+/g, "-")
    .slice(0, SLUG_MAX_LENGTH)
    .replace(/^-+|-+$/g, "")

const optionalPositiveInt = (value: unknown): Option.Option<number> => {
  if (typeof value !== "number" || !Number.isFinite(value)) return Option.none()
  const rounded = Math.trunc(value)
  if (rounded < 0) return Option.none()
  return Option.some(rounded)
}

const parseSchedule = (raw: Record<string, unknown>): Option.Option<DecodedMonitorSchedule> => {
  const schedule = raw.schedule
  if (Predicate.isObject(schedule)) {
    if (schedule.type === "crontab" && typeof schedule.value === "string") {
      return Option.some({ type: "crontab", value: schedule.value })
    }
    if (
      schedule.type === "interval" &&
      typeof schedule.value === "number" &&
      Number.isInteger(schedule.value) &&
      typeof schedule.unit === "string"
    ) {
      return Option.some({ type: "interval", value: schedule.value, unit: schedule.unit })
    }
    return Option.none()
  }

  const scheduleType = raw.schedule_type
  if (scheduleType === "crontab" && typeof schedule === "string") {
    return Option.some({ type: "crontab", value: schedule })
  }
  if (
    scheduleType === "interval" &&
    Array.isArray(schedule) &&
    schedule.length === 2 &&
    typeof schedule[0] === "number" &&
    Number.isInteger(schedule[0]) &&
    typeof schedule[1] === "string"
  ) {
    return Option.some({ type: "interval", value: schedule[0], unit: schedule[1] })
  }
  return Option.none()
}

const parseMonitorConfig = (raw: unknown): Option.Option<DecodedMonitorConfig> => {
  if (!Predicate.isObject(raw)) return Option.none()
  const schedule = parseSchedule(raw)
  if (Option.isNone(schedule)) return Option.none()
  return Option.some({
    schedule: schedule.value,
    checkin_margin: optionalPositiveInt(raw.checkin_margin),
    max_runtime: optionalPositiveInt(raw.max_runtime),
    timezone: optionalTrimmed(raw.timezone, 64),
    failure_issue_threshold: optionalPositiveInt(raw.failure_issue_threshold),
    recovery_threshold: optionalPositiveInt(raw.recovery_threshold),
  })
}

const parseCheckInId = (
  raw: unknown,
): Effect.Effect<
  { readonly id: Option.Option<string>; readonly useLatest: boolean },
  UnreadableCheckIn
> => {
  if (raw === undefined || raw === null || raw === "") {
    return Effect.succeed({ id: Option.none(), useLatest: true })
  }
  if (typeof raw !== "string") {
    return Effect.fail(new UnreadableCheckIn({ reason: "InvalidCheckInId" }))
  }
  const compact = raw.trim().replaceAll("-", "").toLowerCase()
  if (compact === ZERO_CHECKIN_ID) {
    return Effect.succeed({ id: Option.none(), useLatest: true })
  }
  if (!HEX_32.test(compact)) {
    return Effect.fail(new UnreadableCheckIn({ reason: "InvalidCheckInId" }))
  }
  return Effect.succeed({ id: Option.some(compact), useLatest: false })
}

const parseDurationMs = (raw: unknown): Effect.Effect<Option.Option<number>, UnreadableCheckIn> => {
  if (raw === undefined || raw === null) return Effect.succeedNone
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < 0) {
    return Effect.fail(new UnreadableCheckIn({ reason: "InvalidDuration" }))
  }
  const ms = Math.round(raw * 1000)
  if (ms > MAX_DURATION_MS) {
    return Effect.fail(new UnreadableCheckIn({ reason: "InvalidDuration" }))
  }
  return Effect.succeedSome(ms)
}

const parseTraceId = (body: Record<string, unknown>): Option.Option<TraceId> => {
  if (!Predicate.isObject(body.contexts) || !Predicate.isObject(body.contexts.trace)) {
    return Option.none()
  }
  const raw = body.contexts.trace.trace_id
  if (typeof raw !== "string") return Option.none()
  return decodeTraceIdOption(raw.trim().replaceAll("-", "").toLowerCase())
}

const decodeSingleCheckIn = Effect.fnUntraced(function* (payload: Uint8Array) {
  const text = decodeUtf8(payload)
  if (Option.isNone(text)) return yield* new UnreadableCheckIn({ reason: "MalformedPayload" })
  const body = parseJsonObject(text.value)
  if (Option.isNone(body)) return yield* new UnreadableCheckIn({ reason: "MalformedPayload" })

  const slug =
    typeof body.value.monitor_slug === "string" ? slugifySlug(body.value.monitor_slug) : ""
  if (slug.length === 0) {
    return yield* new UnreadableCheckIn({ reason: "InvalidMonitorSlug" })
  }

  const status = decodeStatusOption(body.value.status)
  if (Option.isNone(status)) {
    return yield* new UnreadableCheckIn({ reason: "InvalidStatus" })
  }

  const checkInId = yield* parseCheckInId(body.value.check_in_id)
  const durationMs = yield* parseDurationMs(body.value.duration)

  return {
    check_in_id: checkInId.id,
    use_latest: checkInId.useLatest,
    monitor_slug: slug,
    status: status.value,
    environment: optionalTrimmed(body.value.environment, ENV_MAX_LENGTH),
    duration_ms: durationMs,
    release: optionalTrimmed(body.value.release, RELEASE_MAX_LENGTH),
    trace_id: parseTraceId(body.value),
    monitor_config: parseMonitorConfig(body.value.monitor_config),
  } satisfies DecodedCheckIn
})

export const decodeCheckIns = Effect.fnUntraced(function* (envelope: Envelope) {
  const items = envelope.items.filter((item) => item.header.type === "check_in")
  const results: DecodedCheckIn[] = []
  for (const item of items) {
    results.push(yield* decodeSingleCheckIn(item.payload))
  }
  return results
})
