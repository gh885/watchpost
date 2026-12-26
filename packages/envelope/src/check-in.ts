import {
  MAX_ENVIRONMENT_LENGTH,
  MAX_RELEASE_VERSION_LENGTH,
  TRACE_ID_PATTERN,
  TraceIdSchema,
  slugifyMonitorSlug,
  type TraceId,
} from "@watchpost/events/interfaces"
import { Duration, Effect, Option, Predicate, Schema, SchemaGetter } from "effect"

import {
  decodeNormalizedCompactText,
  decodeUtf8,
  normalizedCompactTextSchema,
  optionalTrimmed,
  parseJsonObject,
} from "./field.ts"
import type { Envelope } from "./parse.ts"

const MAX_DURATION_MS = Duration.toMillis(Duration.days(7))
const ZERO_CHECKIN_ID = "00000000000000000000000000000000"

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
export type DecodedMonitorSchedule = typeof CheckInMonitorScheduleSchema.Type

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

const CompactCheckInIdSchema = normalizedCompactTextSchema.pipe(
  Schema.check(Schema.isPattern(TRACE_ID_PATTERN)),
)
const decodeCompactCheckInId = Schema.decodeUnknownOption(CompactCheckInIdSchema)

const CheckInMonitorSlugSchema = Schema.String.pipe(
  Schema.decodeTo(Schema.String, {
    decode: SchemaGetter.transform((raw: string) => slugifyMonitorSlug(raw)),
    encode: SchemaGetter.transform((value: string) => value),
  }),
  Schema.check(Schema.isMinLength(1)),
)
const decodeCheckInMonitorSlug = Schema.decodeUnknownOption(CheckInMonitorSlugSchema)

const LegacyCrontabScheduleSchema = Schema.Struct({
  schedule_type: Schema.Literal("crontab"),
  schedule: Schema.String,
})
const LegacyIntervalScheduleSchema = Schema.Struct({
  schedule_type: Schema.Literal("interval"),
  schedule: Schema.Tuple([Schema.Int, Schema.String]),
})
const decodeMonitorSchedule = Schema.decodeUnknownOption(CheckInMonitorScheduleSchema)
const decodeLegacyCrontabSchedule = Schema.decodeUnknownOption(LegacyCrontabScheduleSchema)
const decodeLegacyIntervalSchedule = Schema.decodeUnknownOption(LegacyIntervalScheduleSchema)

const TraceIdContextSchema = Schema.Struct({
  contexts: Schema.Struct({
    trace: Schema.Struct({
      trace_id: Schema.String,
    }),
  }),
})
const decodeTraceIdContext = Schema.decodeUnknownOption(TraceIdContextSchema)

const RoundedNonNegativeIntSchema = Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0)).pipe(
  Schema.decodeTo(Schema.Int, {
    decode: SchemaGetter.transform(Math.trunc),
    encode: SchemaGetter.transform((value: number) => value),
  }),
)
const decodeRoundedNonNegativeInt = Schema.decodeUnknownOption(RoundedNonNegativeIntSchema)

const CheckInDurationSchema = Schema.Finite.check(
  Schema.isGreaterThanOrEqualTo(0),
  Schema.makeFilter((seconds: number) => Math.round(seconds * 1000) <= MAX_DURATION_MS),
).pipe(
  Schema.decodeTo(Schema.Int, {
    decode: SchemaGetter.transform((seconds: number) => Math.round(seconds * 1000)),
    encode: SchemaGetter.transform((milliseconds: number) => milliseconds / 1000),
  }),
)
const decodeCheckInDuration = Schema.decodeUnknownOption(CheckInDurationSchema)

const optionalPositiveInt = (value: unknown): Option.Option<number> =>
  decodeRoundedNonNegativeInt(value)

const parseSchedule = (raw: Record<string, unknown>): Option.Option<DecodedMonitorSchedule> => {
  if (Predicate.isObject(raw.schedule)) {
    return decodeMonitorSchedule(raw.schedule)
  }
  const crontab = decodeLegacyCrontabSchedule(raw)
  if (Option.isSome(crontab)) {
    return Option.some({ type: "crontab", value: crontab.value.schedule })
  }
  const interval = decodeLegacyIntervalSchedule(raw)
  if (Option.isSome(interval)) {
    const [value, unit] = interval.value.schedule
    return Option.some({ type: "interval", value, unit })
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

export const parseCheckInId = (
  raw: unknown,
): Effect.Effect<
  { readonly id: Option.Option<string>; readonly useLatest: boolean },
  UnreadableCheckIn
> => {
  if (raw === undefined || raw === null || raw === "") {
    return Effect.succeed({ id: Option.none(), useLatest: true })
  }
  const compact = decodeCompactCheckInId(raw)
  if (Option.isNone(compact)) {
    return Effect.fail(new UnreadableCheckIn({ reason: "InvalidCheckInId" }))
  }
  if (compact.value === ZERO_CHECKIN_ID) {
    return Effect.succeed({ id: Option.none(), useLatest: true })
  }
  return Effect.succeed({ id: Option.some(compact.value), useLatest: false })
}

export const parseCheckInDurationMs = (
  raw: unknown,
): Effect.Effect<Option.Option<number>, UnreadableCheckIn> => {
  if (raw === undefined || raw === null) return Effect.succeedNone
  const duration = decodeCheckInDuration(raw)
  if (Option.isNone(duration)) {
    return Effect.fail(new UnreadableCheckIn({ reason: "InvalidDuration" }))
  }
  return Effect.succeedSome(duration.value)
}

const parseTraceId = (body: Record<string, unknown>): Option.Option<TraceId> =>
  Option.flatMap(decodeTraceIdContext(body), (decoded) =>
    Option.flatMap(
      decodeNormalizedCompactText(decoded.contexts.trace.trace_id),
      decodeTraceIdOption,
    ),
  )

const decodeSingleCheckIn = Effect.fnUntraced(function* (payload: Uint8Array) {
  const text = decodeUtf8(payload)
  if (Option.isNone(text)) return yield* new UnreadableCheckIn({ reason: "MalformedPayload" })
  const body = parseJsonObject(text.value)
  if (Option.isNone(body)) return yield* new UnreadableCheckIn({ reason: "MalformedPayload" })

  const slug = decodeCheckInMonitorSlug(body.value.monitor_slug)
  if (Option.isNone(slug)) {
    return yield* new UnreadableCheckIn({ reason: "InvalidMonitorSlug" })
  }

  const status = decodeStatusOption(body.value.status)
  if (Option.isNone(status)) {
    return yield* new UnreadableCheckIn({ reason: "InvalidStatus" })
  }

  const checkInId = yield* parseCheckInId(body.value.check_in_id)
  const durationMs = yield* parseCheckInDurationMs(body.value.duration)

  return {
    check_in_id: checkInId.id,
    use_latest: checkInId.useLatest,
    monitor_slug: slug.value,
    status: status.value,
    environment: optionalTrimmed(body.value.environment, MAX_ENVIRONMENT_LENGTH),
    duration_ms: durationMs,
    release: optionalTrimmed(body.value.release, MAX_RELEASE_VERSION_LENGTH),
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
