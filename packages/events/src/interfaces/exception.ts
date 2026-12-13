import { Schema } from "effect"

export const FrameSchema = Schema.Struct({
  filename: Schema.optionalKey(Schema.String),
  abs_path: Schema.optionalKey(Schema.String),
  function: Schema.optionalKey(Schema.String),
  lineno: Schema.optionalKey(Schema.Int),
  colno: Schema.optionalKey(Schema.Int),
  in_app: Schema.optionalKey(Schema.Boolean),
  context_line: Schema.optionalKey(Schema.String),
  pre_context: Schema.optionalKey(Schema.Array(Schema.String)),
  post_context: Schema.optionalKey(Schema.Array(Schema.String)),
})

export type Frame = typeof FrameSchema.Type

export const StacktraceSchema = Schema.Struct({
  frames: Schema.Array(FrameSchema),
})

export type Stacktrace = typeof StacktraceSchema.Type

export const MechanismSchema = Schema.Struct({
  type: Schema.optionalKey(Schema.String),
  handled: Schema.optionalKey(Schema.Boolean),
})

export type Mechanism = typeof MechanismSchema.Type

export const ExceptionValueSchema = Schema.Struct({
  type: Schema.optionalKey(Schema.String),
  value: Schema.optionalKey(Schema.String),
  mechanism: Schema.optionalKey(MechanismSchema),
  stacktrace: Schema.optionalKey(StacktraceSchema),
})

export type ExceptionValue = typeof ExceptionValueSchema.Type

export const ExceptionSchema = Schema.Struct({
  values: Schema.Array(ExceptionValueSchema),
})

export type Exception = typeof ExceptionSchema.Type
