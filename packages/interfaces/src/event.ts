import { Schema } from "effect";

export const LevelSchema = Schema.Literals(["fatal", "error", "warning", "info", "debug"]);

export type Level = typeof LevelSchema.Type;

export const EventTypeSchema = Schema.Literals(["error", "transaction", "generic"]);

export type EventType = typeof EventTypeSchema.Type;

export const EventSchema = Schema.Struct({
  type: EventTypeSchema,
  event_id: Schema.String,
  timestamp: Schema.Finite,
  level: Schema.optional(LevelSchema),
  platform: Schema.optional(Schema.String),
});

export type Event = typeof EventSchema.Type;
