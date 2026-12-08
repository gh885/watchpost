import { Schema } from "effect"

export const TraceContextSchema = Schema.Struct({
  trace_id: Schema.optionalKey(Schema.String),
  span_id: Schema.optionalKey(Schema.String),
})

export type TraceContext = typeof TraceContextSchema.Type

export const ContextsSchema = Schema.Struct({
  trace: Schema.optionalKey(TraceContextSchema),
})

export type Contexts = typeof ContextsSchema.Type
