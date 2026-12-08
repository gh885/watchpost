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

const TRANSIENCE = {
  Unauthenticated: "permanent",
  Denied: "permanent",
  Invalid: "permanent",
  TooLarge: "permanent",
  NotFound: "permanent",
  Corrupt: "permanent",
  Unavailable: "transient",
  LeaseLost: "transient",
  SqlError: "transient",
  TimeoutError: "transient",
  Defect: "permanent",
} as const satisfies Record<FailureCode, "transient" | "permanent">

export const FailureCodeSchema = Schema.Literals(FAILURE_CODE_VALUES)

export const isTransient = (code: FailureCode): boolean => TRANSIENCE[code] === "transient"

export const FailureSchema = Schema.Struct({
  code: FailureCodeSchema,
  context: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
})

export type Failure = typeof FailureSchema.Type

export const FAILURE_FIELDS = {
  code: FailureCodeSchema,
  context: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
} as const

export const toFailure = (failure: {
  readonly code: FailureCode
  readonly context?: Record<string, unknown>
}): Failure =>
  failure.context === undefined
    ? { code: failure.code }
    : { code: failure.code, context: failure.context }
