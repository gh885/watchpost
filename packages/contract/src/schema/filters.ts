import { TimestampSchema } from "@watchpost/events/interfaces"
import { Schema } from "effect"

export const timeRangeFields = {
  start: Schema.optionalKey(TimestampSchema),
  end: Schema.optionalKey(TimestampSchema),
}

export const eventFilterFields = {
  environment: Schema.optionalKey(Schema.String),
  release: Schema.optionalKey(Schema.String),
  ...timeRangeFields,
}

export type EventFilterQuery = Schema.Struct.Type<typeof eventFilterFields>

export const eventSearchFields = {
  query: Schema.optionalKey(Schema.String),
}

export const validEventRange = Schema.makeFilter(
  (query: { readonly start?: number; readonly end?: number }) =>
    query.start === undefined || query.end === undefined || query.start <= query.end,
)
