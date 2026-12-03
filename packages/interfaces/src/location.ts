import { Schema } from "effect"

export const LocationSchema = Schema.Struct({
  filename: Schema.optional(Schema.String),
  function: Schema.optional(Schema.String),
  lineno: Schema.optional(Schema.Int),
})

export type Location = typeof LocationSchema.Type
