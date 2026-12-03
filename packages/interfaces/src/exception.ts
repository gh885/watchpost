import { Schema } from "effect"

export const FrameSchema = Schema.Struct({
  filename: Schema.optional(Schema.String),
  abs_path: Schema.optional(Schema.String),
  function: Schema.optional(Schema.String),
  lineno: Schema.optional(Schema.Int),
  colno: Schema.optional(Schema.Int),
  in_app: Schema.optional(Schema.Boolean),
})

export type Frame = typeof FrameSchema.Type

export const StacktraceSchema = Schema.Struct({
  frames: Schema.Array(FrameSchema),
})

export type Stacktrace = typeof StacktraceSchema.Type

export const ExceptionValueSchema = Schema.Struct({
  type: Schema.optional(Schema.String),
  value: Schema.optional(Schema.String),
  stacktrace: Schema.optional(StacktraceSchema),
})

export type ExceptionValue = typeof ExceptionValueSchema.Type

export const ExceptionSchema = Schema.Struct({
  values: Schema.Array(ExceptionValueSchema),
})

export type Exception = typeof ExceptionSchema.Type
