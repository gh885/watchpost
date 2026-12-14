import { Schema } from "effect"

import { ContextsSchema } from "./contexts.ts"
import { ExceptionSchema } from "./exception.ts"
import { MessageSchema } from "./message.ts"

export const EventIdSchema = Schema.String.check(Schema.isPattern(/^[0-9a-f]{32}$/u)).pipe(
  Schema.brand("EventId"),
)

export type EventId = typeof EventIdSchema.Type

export const TimestampSchema = Schema.Finite.check(
  Schema.isBetween({ minimum: 0, maximum: 253402300799 }),
)

export type Timestamp = typeof TimestampSchema.Type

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
})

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
  user: Schema.optionalKey(UserSchema),
  fingerprint: Schema.optionalKey(Schema.Array(Schema.String)),
})

export type Event = typeof EventSchema.Type
