import { Schema } from "effect"

export const MessageSchema = Schema.Struct({
  template: Schema.optionalKey(Schema.String),
  formatted: Schema.optionalKey(Schema.String),
  params: Schema.optionalKey(Schema.Array(Schema.Unknown)),
})

export type Message = typeof MessageSchema.Type
