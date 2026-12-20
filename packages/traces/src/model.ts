import { EventIdSchema } from "@watchpost/events/interfaces"
import { Schema } from "effect"

export const TraceIdSchema = Schema.String.check(Schema.isPattern(/^[0-9a-f]{32}$/u)).pipe(
  Schema.brand("TraceId"),
)
export type TraceId = typeof TraceIdSchema.Type

export const SpanIdSchema = Schema.String.check(Schema.isPattern(/^[0-9a-f]{16}$/u)).pipe(
  Schema.brand("SpanId"),
)
export type SpanId = typeof SpanIdSchema.Type

const optionalString = Schema.OptionFromNullOr(Schema.String)

export const TraceSpanSchema = Schema.Struct({
  span_id: SpanIdSchema,
  parent_span_id: Schema.OptionFromNullOr(SpanIdSchema),
  transaction_event_id: EventIdSchema,
  is_transaction: Schema.Boolean,
  op: optionalString,
  description: optionalString,
  start_timestamp: Schema.Finite,
  end_timestamp: Schema.Finite,
  status: optionalString,
  tags: Schema.Record(Schema.String, Schema.String),
  measurements: Schema.Record(Schema.String, Schema.Finite),
  release: optionalString,
  environment: optionalString,
})
export type TraceSpan = typeof TraceSpanSchema.Type
