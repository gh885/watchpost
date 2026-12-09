import {
  EventSchema,
  EventTypeSchema,
  type Event,
  type EventType,
  EventIdSchema,
  type EventId,
  type RawEvent,
} from "@watchpost/events/interfaces"

import { Option, Result, Schema, SchemaGetter } from "effect"
import { decodeUtf8, parseJsonObject } from "../json.ts"
import { contextsSchema } from "./contexts.ts"
import { exceptionSchema, flattenException } from "./exception.ts"
import { discardInvalid, discardInvalidFields } from "../field.ts"
import { mergeMessage, messageSchema } from "./message.ts"

export const PayloadErrorSchema = Schema.Literals([
  "MalformedPayload",
  "UnsupportedType",
  "InvalidEventId",
])

export type PayloadErrorCode = typeof PayloadErrorSchema.Type

type EventFields = Omit<Event, "event_id" | "timestamp"> & {
  readonly event_id?: EventId
  readonly timestamp?: number
}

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
  message: discardInvalid(Schema.Union([Schema.String, messageSchema])),
  logentry: discardInvalid(messageSchema),
  exception: discardInvalid(exceptionSchema),
  contexts: discardInvalid(contextsSchema),
})

const decodeFields = Schema.decodeUnknownResult(payloadSchema)
const decodeEventId = Schema.decodeUnknownOption(EventIdSchema)

export type DecodedPayload = {
  readonly event: EventFields
  readonly raw: RawEvent
}

export const decodePayload = (
  payload: Uint8Array,
): Result.Result<DecodedPayload, PayloadErrorCode> => {
  const text = decodeUtf8(payload)
  if (Option.isNone(text)) return Result.fail("MalformedPayload")

  const body = parseJsonObject(text.value)
  if (Option.isNone(body)) return Result.fail("MalformedPayload")

  if (body.value.event_id !== undefined && Option.isNone(decodeEventId(body.value.event_id)))
    return Result.fail("InvalidEventId")

  const decoded = decodeFields(body.value)
  if (Result.isFailure(decoded)) return Result.fail("UnsupportedType")

  const { logentry, message, exception, ...fields } = decoded.success
  const event: EventFields = {
    ...fields,
    type: Option.getOrElse(Option.fromUndefinedOr(fields.type), () => "error" as const),
    ...Option.match(
      mergeMessage(Option.fromUndefinedOr(message), Option.fromUndefinedOr(logentry)),
      {
        onNone: () => ({}),
        onSome: (merged) => ({ message: merged }),
      },
    ),
    ...Option.match(flattenException(Option.fromUndefinedOr(exception)), {
      onNone: () => ({}),
      onSome: (flattened) => ({ exception: flattened }),
    }),
  }
  return Result.succeed({ event, raw: body.value })
}
