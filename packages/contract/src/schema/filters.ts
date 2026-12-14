import { Schema } from "effect"

import { TimestampSchema } from "./vocabulary.ts"

export const eventFilterFields = {
  environment: Schema.optionalKey(Schema.String),
  release: Schema.optionalKey(Schema.String),
  start: Schema.optionalKey(TimestampSchema),
  end: Schema.optionalKey(TimestampSchema),
}

export const validEventRange = Schema.makeFilter(
  (query: { readonly start?: number; readonly end?: number }) =>
    query.start === undefined || query.end === undefined || query.start <= query.end,
)
