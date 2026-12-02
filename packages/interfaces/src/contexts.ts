import { Schema } from "effect";

export const TraceContextSchema = Schema.Struct({
  trace_id: Schema.optional(Schema.String),
  span_id: Schema.optional(Schema.String),
});

export type TraceContext = typeof TraceContextSchema.Type;

export const ContextsSchema = Schema.Struct({
  trace: Schema.optional(TraceContextSchema),
});

export type Contexts = typeof ContextsSchema.Type;
