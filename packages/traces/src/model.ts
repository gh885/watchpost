import {
  EventIdSchema,
  SpanIdSchema,
  TraceIdSchema,
  type SpanId,
  type TraceId,
} from "@watchpost/events/interfaces"
import { Schema } from "effect"

export { SpanIdSchema, TraceIdSchema, type SpanId, type TraceId }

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
