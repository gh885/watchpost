import { Schema } from "effect";
import { ContextsSchema } from "./contexts.ts";
import { ExceptionSchema } from "./exception.ts";
import { MessageSchema } from "./message.ts";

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
  environment: Schema.optional(Schema.String),
  release: Schema.optional(Schema.String),
  message: Schema.optional(MessageSchema),
  exception: Schema.optional(ExceptionSchema),
  contexts: Schema.optional(ContextsSchema),
  fingerprint: Schema.optional(Schema.Array(Schema.String)),
});

export type Event = typeof EventSchema.Type;
