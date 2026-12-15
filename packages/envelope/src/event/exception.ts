import type { Exception } from "@watchpost/events/interfaces"
import { Option, Schema } from "effect"

import { discardInvalid, discardInvalidItems } from "../field.ts"

const frameSchema = Schema.Struct({
  filename: discardInvalid(Schema.String),
  abs_path: discardInvalid(Schema.String),
  function: discardInvalid(Schema.String),
  lineno: discardInvalid(Schema.Int),
  colno: discardInvalid(Schema.Int),
  in_app: discardInvalid(Schema.Boolean),
}).check(Schema.makeFilter((frame) => frame.filename !== undefined || frame.abs_path !== undefined))

const stacktraceSchema = Schema.Struct({
  frames: discardInvalidItems(frameSchema),
})

const mechanismSchema = Schema.Struct({
  type: discardInvalid(Schema.String),
  handled: discardInvalid(Schema.Boolean),
})

const valueSchema = Schema.Struct({
  type: discardInvalid(Schema.String),
  value: discardInvalid(Schema.String),
  mechanism: discardInvalid(mechanismSchema),
  stacktrace: discardInvalid(stacktraceSchema),
}).check(Schema.makeFilter((value) => value.type !== undefined || value.value !== undefined))

export const exceptionSchema = Schema.Struct({
  values: discardInvalidItems(valueSchema),
})

export type ExceptionFields = typeof exceptionSchema.Type

export const flattenException = (
  exception: Option.Option<ExceptionFields>,
): Option.Option<Exception> =>
  Option.flatMap(exception, (value) => {
    const values = value.values.map((entry) => {
      const { stacktrace, ...rest } = entry
      const frames = Option.match(Option.fromUndefinedOr(stacktrace), {
        onNone: () => [],
        onSome: (trace) => trace.frames,
      })
      return frames.length === 0 ? rest : { ...rest, stacktrace: { frames } }
    })
    return values.length === 0 ? Option.none() : Option.some({ values })
  })
