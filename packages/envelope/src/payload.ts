import {
  EventIdSchema,
  EventSchema,
  EventTypeSchema,
  TimestampInputSchema,
  type Event,
  type EventId,
  type EventType,
  type RawEvent,
} from "@watchpost/events"
import { Option, Result, Schema, SchemaGetter, Struct } from "effect"

import {
  decodeUtf8,
  discardInvalid,
  discardInvalidFields,
  discardInvalidItems,
  parseJsonObject,
} from "./field.ts"

export const PayloadErrorSchema = Schema.Literals([
  "MalformedPayload",
  "UnsupportedType",
  "InvalidEventId",
])

export type PayloadErrorCode = typeof PayloadErrorSchema.Type

export type EventFields = Omit<Event, "event_id" | "timestamp"> & {
  readonly event_id?: EventId
  readonly timestamp?: number
}

export type DecodedPayload = {
  readonly event: EventFields
  readonly raw: RawEvent
}

const traceSchema = Schema.Struct(
  discardInvalidFields({
    trace_id: Schema.String,
    span_id: Schema.String,
    parent_span_id: Schema.String,
    op: Schema.String,
    status: Schema.String,
  }),
).check(
  Schema.makeFilter(
    (trace) =>
      trace.trace_id !== undefined ||
      trace.span_id !== undefined ||
      trace.parent_span_id !== undefined,
  ),
)

const spanPayloadSchema = Schema.Struct({
  span_id: Schema.String,
  start_timestamp: TimestampInputSchema,
  timestamp: TimestampInputSchema,
  trace_id: discardInvalid(Schema.String),
  parent_span_id: discardInvalid(Schema.String),
  op: discardInvalid(Schema.String),
  description: discardInvalid(Schema.String),
  status: discardInvalid(Schema.String),
  tags: discardInvalid(Schema.Record(Schema.String, Schema.String)),
})

const contextsSchema = Schema.Struct({
  trace: discardInvalid(traceSchema),
}).check(Schema.makeFilter((contexts) => contexts.trace !== undefined))

const frameSchema = Schema.Struct(
  discardInvalidFields({
    filename: Schema.String,
    abs_path: Schema.String,
    function: Schema.String,
    lineno: Schema.Int,
    colno: Schema.Int,
    in_app: Schema.Boolean,
  }),
).check(Schema.makeFilter((frame) => frame.filename !== undefined || frame.abs_path !== undefined))

const exceptionSchema = Schema.Struct({
  values: discardInvalidItems(
    Schema.Struct({
      ...discardInvalidFields({
        type: Schema.String,
        value: Schema.String,
        mechanism: Schema.Struct(
          discardInvalidFields({ type: Schema.String, handled: Schema.Boolean }),
        ),
        stacktrace: Schema.Struct({ frames: discardInvalidItems(frameSchema) }).check(
          Schema.makeFilter(({ frames }) => frames.length > 0),
        ),
      }),
    }).check(Schema.makeFilter((value) => value.type !== undefined || value.value !== undefined)),
  ),
}).check(Schema.makeFilter(({ values }) => values.length > 0))

const messageSchema = Schema.Struct(
  discardInvalidFields({
    message: Schema.String,
    formatted: Schema.String,
    params: Schema.Array(Schema.Unknown),
  }),
)

const measurementValueSchema = Schema.Union([
  Schema.Finite,
  Schema.Struct({ value: Schema.Finite }).pipe(
    Schema.decodeTo(Schema.Finite, {
      decode: SchemaGetter.transform(({ value }) => value),
      encode: SchemaGetter.transform((value) => ({ value })),
    }),
  ),
])
const decodeMeasurementValue = Schema.decodeUnknownOption(measurementValueSchema)

const measurementsSchema = Schema.Record(Schema.String, Schema.Unknown).pipe(
  Schema.decodeTo(Schema.Record(Schema.String, Schema.Finite), {
    decode: SchemaGetter.transform((record) => {
      const result: Record<string, number> = {}
      for (const [key, entry] of Object.entries(record)) {
        const value = decodeMeasurementValue(entry)
        if (Option.isSome(value)) result[key] = value.value
      }
      return result
    }),
    encode: SchemaGetter.transform((record) => ({ ...record })),
  }),
  Schema.check(Schema.makeFilter((record) => Object.keys(record).length > 0)),
)

type MessageFields = typeof messageSchema.Type

const payloadType = Schema.Union([EventTypeSchema, Schema.Literal("default")]).pipe(
  Schema.decodeTo(EventTypeSchema, {
    decode: SchemaGetter.transform((type): EventType => (type === "default" ? "error" : type)),
    encode: SchemaGetter.transform((type) => type),
  }),
)

const payloadSchema = Schema.Struct({
  ...discardInvalidFields(EventSchema.fields),
  type: Schema.optionalKey(payloadType),
  event_id: Schema.optionalKey(EventIdSchema),
  timestamp: discardInvalid(TimestampInputSchema),
  start_timestamp: discardInvalid(TimestampInputSchema),
  message: discardInvalid(Schema.Union([Schema.String, messageSchema])),
  logentry: discardInvalid(messageSchema),
  exception: discardInvalid(exceptionSchema),
  contexts: discardInvalid(contextsSchema),
  spans: discardInvalid(discardInvalidItems(spanPayloadSchema)),
  measurements: discardInvalid(measurementsSchema),
})

const decodeFields = Schema.decodeUnknownResult(payloadSchema)
const decodeEventId = Schema.decodeUnknownOption(EventIdSchema)

const mergeMessage = (
  message: string | MessageFields | undefined,
  logentry: MessageFields | undefined,
): Pick<EventFields, "message"> => {
  const primary = typeof message === "string" ? { formatted: message } : message
  const fields = { ...logentry, ...primary }
  if (fields.message === undefined && fields.formatted === undefined) return {}
  return { message: Struct.renameKeys(fields, { message: "template" }) }
}

export const decodePayload = (
  payload: Uint8Array,
  defaultType: EventType = "error",
): Result.Result<DecodedPayload, PayloadErrorCode> => {
  const body = Option.flatMap(decodeUtf8(payload), parseJsonObject)
  if (Option.isNone(body)) return Result.fail("MalformedPayload")

  if (body.value.event_id !== undefined && Option.isNone(decodeEventId(body.value.event_id))) {
    return Result.fail("InvalidEventId")
  }

  const decoded = decodeFields(body.value)
  if (Result.isFailure(decoded)) return Result.fail("UnsupportedType")

  const { logentry, message, ...fields } = decoded.success
  return Result.succeed({
    event: { ...fields, type: fields.type ?? defaultType, ...mergeMessage(message, logentry) },
    raw: body.value,
  })
}
