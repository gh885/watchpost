import { Schema } from "effect"
import { ContextsSchema } from "./contexts.ts"
import { ExceptionSchema } from "./exception.ts"
import { EventIdSchema } from "./id.ts"
import { MessageSchema } from "./message.ts"

export const TimestampSchema = Schema.Finite.check(
  Schema.isBetween({ minimum: 0, maximum: 253402300799 }),
)

export type Timestamp = typeof TimestampSchema.Type

export const TimestampMillisSchema = Schema.Int.check(
  Schema.isBetween({ minimum: 0, maximum: 253402300799000 }),
)

export const LEVEL_VALUES = ["fatal", "error", "warning", "info", "debug"] as const

export const LevelSchema = Schema.Literals(LEVEL_VALUES)

export type Level = typeof LevelSchema.Type

export const EVENT_TYPE_VALUES = ["error", "transaction", "generic"] as const

export const EventTypeSchema = Schema.Literals(EVENT_TYPE_VALUES)

export type EventType = typeof EventTypeSchema.Type

export const UserSchema = Schema.Struct({
  id: Schema.optional(Schema.String),
  username: Schema.optional(Schema.String),
  email: Schema.optional(Schema.String),
  ip_address: Schema.optional(Schema.String),
})

export type User = typeof UserSchema.Type

export const EventSchema = Schema.Struct({
  type: EventTypeSchema,
  event_id: EventIdSchema,
  timestamp: TimestampSchema,
  level: Schema.optional(LevelSchema),
  platform: Schema.optional(Schema.String),
  environment: Schema.optional(Schema.String),
  release: Schema.optional(Schema.String),
  message: Schema.optional(MessageSchema),
  exception: Schema.optional(ExceptionSchema),
  contexts: Schema.optional(ContextsSchema),
  user: Schema.optional(UserSchema),
  fingerprint: Schema.optional(Schema.Array(Schema.String)),
})

export type Event = typeof EventSchema.Type
