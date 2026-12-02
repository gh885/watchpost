import { Schema } from "effect";
import { discardInvalid } from "../field.ts";

const traceSchema = Schema.Struct({
  trace_id: discardInvalid(Schema.String),
  span_id: discardInvalid(Schema.String),
}).check(Schema.makeFilter((trace) => trace.trace_id !== undefined || trace.span_id !== undefined));

export const contextsSchema = Schema.Struct({
  trace: discardInvalid(traceSchema),
}).check(Schema.makeFilter((contexts) => contexts.trace !== undefined));
