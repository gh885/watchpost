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

export class UnauthenticatedError extends Schema.TaggedError<
  UnauthenticatedError,
  { readonly brand: unique symbol }
>()("UnauthenticatedError", {
  code: Schema.tag("Unauthenticated"),
  detail: Schema.optionalKey(Schema.String),
  context: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
  cause: Schema.optionalKey(Schema.Defect()),
}) {}

export class DeniedError extends Schema.TaggedError<
  DeniedError,
  { readonly brand: unique symbol }
>()("DeniedError", {
  code: Schema.tag("Denied"),
  detail: Schema.optionalKey(Schema.String),
  context: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
  cause: Schema.optionalKey(Schema.Defect()),
}) {}

export class InvalidError extends Schema.TaggedError<
  InvalidError,
  { readonly brand: unique symbol }
>()("InvalidError", {
  code: Schema.tag("Invalid"),
  detail: Schema.optionalKey(Schema.String),
  context: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
  cause: Schema.optionalKey(Schema.Defect()),
}) {}

export class TooLargeError extends Schema.TaggedError<
  TooLargeError,
  { readonly brand: unique symbol }
>()("TooLargeError", {
  code: Schema.tag("TooLarge"),
  detail: Schema.optionalKey(Schema.String),
  context: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
  cause: Schema.optionalKey(Schema.Defect()),
}) {}

export class NotFoundError extends Schema.TaggedError<
  NotFoundError,
  { readonly brand: unique symbol }
>()("NotFoundError", {
  code: Schema.tag("NotFound"),
  detail: Schema.optionalKey(Schema.String),
  context: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
  cause: Schema.optionalKey(Schema.Defect()),
}) {}

export class CorruptError extends Schema.TaggedError<
  CorruptError,
  { readonly brand: unique symbol }
>()("CorruptError", {
  code: Schema.tag("Corrupt"),
  detail: Schema.optionalKey(Schema.String),
  context: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
  cause: Schema.optionalKey(Schema.Defect()),
}) {}

export class UnavailableError extends Schema.TaggedError<
  UnavailableError,
  { readonly brand: unique symbol }
>()("UnavailableError", {
  code: Schema.tag("Unavailable"),
  detail: Schema.optionalKey(Schema.String),
  context: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
  cause: Schema.optionalKey(Schema.Defect()),
}) {}

export class LeaseLostError extends Schema.TaggedError<
  LeaseLostError,
  { readonly brand: unique symbol }
>()("LeaseLostError", {
  code: Schema.tag("LeaseLost"),
  detail: Schema.optionalKey(Schema.String),
  context: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
  cause: Schema.optionalKey(Schema.Defect()),
}) {}

export class DatabaseError extends Schema.TaggedError<
  DatabaseError,
  { readonly brand: unique symbol }
>()("DatabaseError", {
  code: Schema.tag("SqlError"),
  detail: Schema.optionalKey(Schema.String),
  context: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
  cause: Schema.optionalKey(Schema.Defect()),
}) {}

export class TimeoutError extends Schema.TaggedError<
  TimeoutError,
  { readonly brand: unique symbol }
>()("TimeoutError", {
  code: Schema.tag("TimeoutError"),
  detail: Schema.optionalKey(Schema.String),
  context: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
  cause: Schema.optionalKey(Schema.Defect()),
}) {}

export class DefectError extends Schema.TaggedError<
  DefectError,
  { readonly brand: unique symbol }
>()("DefectError", {
  code: Schema.tag("Defect"),
  detail: Schema.optionalKey(Schema.String),
  context: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
  cause: Schema.optionalKey(Schema.Defect()),
}) {}

export const failure = <const Code extends FailureCode>(
  code: Code,
  fields?: { readonly detail?: string; readonly context?: Record<string, unknown> },
): FailureOf<Code> => (fields === undefined ? { code } : { code, ...fields })
