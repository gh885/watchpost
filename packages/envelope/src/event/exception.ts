import { Schema } from "effect"
import { discardInvalid } from "../field.ts"

const frameSchema = Schema.Struct({
  filename: discardInvalid(Schema.String),
  abs_path: discardInvalid(Schema.String),
  function: discardInvalid(Schema.String),
  lineno: discardInvalid(Schema.Int),
  colno: discardInvalid(Schema.Int),
  in_app: discardInvalid(Schema.Boolean),
}).check(Schema.makeFilter((frame) => frame.filename !== undefined || frame.abs_path !== undefined))

const stacktraceSchema = Schema.Struct({
  frames: Schema.Array(discardInvalid(frameSchema)),
})

const valueSchema = Schema.Struct({
  type: discardInvalid(Schema.String),
  value: discardInvalid(Schema.String),
  stacktrace: discardInvalid(stacktraceSchema),
}).check(Schema.makeFilter((value) => value.type !== undefined || value.value !== undefined))

export const exceptionSchema = Schema.Struct({
  values: Schema.Array(discardInvalid(valueSchema)),
})

export const flattenException = (exception: typeof exceptionSchema.Type | undefined) => {
  const values = exception?.values.flatMap((value) => {
    if (value === undefined) return []
    const frames = value.stacktrace?.frames.filter((frame) => frame !== undefined) ?? []
    return [{ ...value, stacktrace: frames.length === 0 ? undefined : { frames } }]
  })
  return values === undefined || values.length === 0 ? undefined : { values }
}
