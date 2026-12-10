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
  context: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
})

export type Failure = typeof FailureSchema.Type

export const failureCodeSchema = <const Codes extends readonly FailureCode[]>(codes: Codes) =>
  Schema.Literals(codes)

export const FAILURE_FIELDS = {
  code: FailureCodeSchema,
  context: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
} as const
