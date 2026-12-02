import { Schema } from "effect";

export const MessageSchema = Schema.Struct({
  template: Schema.optional(Schema.String),
  formatted: Schema.optional(Schema.String),
});

export type Message = typeof MessageSchema.Type;
