import { Schema } from "effect"

export const FAILURE_CODE_VALUES = [
  "Unauthenticated",
  "Denied",
  "Invalid",
  "TooLarge",
  "NotFound",
  "Corrupt",
  "Unavailable",
  "LeaseLost",
  "SqlError",
  "TimeoutError",
  "Defect",
] as const

export type FailureCode = (typeof FAILURE_CODE_VALUES)[number]

export const FailureCodeSchema = Schema.Literals(FAILURE_CODE_VALUES)

export const FailureSchema = Schema.Struct({
  code: FailureCodeSchema,
  detail: Schema.optionalKey(Schema.String),
  context: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
})

export type Failure = typeof FailureSchema.Type

export type FailureOf<Code extends FailureCode> = Failure & { readonly code: Code }

export const failure = <const Code extends FailureCode>(
  code: Code,
  fields?: { readonly detail?: string; readonly context?: Record<string, unknown> },
): FailureOf<Code> => (fields === undefined ? { code } : { code, ...fields })

export const failureCodeSchema = <const Codes extends readonly FailureCode[]>(codes: Codes) =>
  Schema.Literals(codes)

export const FAILURE_FIELDS = {
  code: FailureCodeSchema,
  detail: Schema.optionalKey(Schema.String),
  context: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
} as const
