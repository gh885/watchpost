import { ProjectEventSchema, TimestampSchema } from "@watchpost/events/interfaces"
import { Schema } from "effect"

export const EVENT_TOPIC_VALUES = ["error", "transaction"] as const
export const EventTopicSchema = Schema.Literals(EVENT_TOPIC_VALUES)
export type EventTopic = typeof EventTopicSchema.Type

export const topicOfEventType = (type: string): EventTopic =>
  type === "transaction" ? "transaction" : "error"

export const EventPayloadSchema = Schema.Struct({
  version: Schema.Literal(1),
  event: ProjectEventSchema,
  receivedAt: TimestampSchema,
  projectRoot: Schema.optionalKey(Schema.String),
  configRevision: Schema.Int.check(Schema.isGreaterThan(0)),
})

export type EventPayload = typeof EventPayloadSchema.Type
