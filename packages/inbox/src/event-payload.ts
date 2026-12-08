import { ProjectEventSchema } from "@watchpost/events/interfaces"
import { Schema } from "effect"

export const EventPayloadSchema = Schema.Struct({
  version: Schema.Literal(1),
  event: ProjectEventSchema,
  receivedAt: Schema.Finite,
  projectRoot: Schema.optionalKey(Schema.String),
  configRevision: Schema.Int.check(Schema.isGreaterThan(0)),
})

export type EventPayload = typeof EventPayloadSchema.Type
