import { Schema } from "effect"

export const LocationSchema = Schema.Struct({
  filename: Schema.optionalKey(Schema.String),
  function: Schema.optionalKey(Schema.String),
  lineno: Schema.optionalKey(Schema.Int),
})

export type Location = typeof LocationSchema.Type
