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

const failureFields = {
  detail: Schema.optionalKey(Schema.String),
  cause: Schema.optionalKey(Schema.Defect()),
}

const reasonFields = {
  ...failureFields,
  reason: Schema.optionalKey(Schema.String),
}

export class UnauthenticatedError extends Schema.TaggedError<
  UnauthenticatedError,
  { readonly brand: unique symbol }
>()("UnauthenticatedError", {
  ...failureFields,
  code: Schema.tag("Unauthenticated"),
}) {}

export class DeniedError extends Schema.TaggedError<
  DeniedError,
  { readonly brand: unique symbol }
>()("DeniedError", {
  ...failureFields,
  code: Schema.tag("Denied"),
}) {}

export class NotFoundError extends Schema.TaggedError<
  NotFoundError,
  { readonly brand: unique symbol }
>()("NotFoundError", {
  ...failureFields,
  code: Schema.tag("NotFound"),
}) {}

export class TooLargeError extends Schema.TaggedError<
  TooLargeError,
  { readonly brand: unique symbol }
>()("TooLargeError", {
  ...failureFields,
  code: Schema.tag("TooLarge"),
}) {}

export class InvalidError extends Schema.TaggedError<
  InvalidError,
  { readonly brand: unique symbol }
>()("InvalidError", {
  ...reasonFields,
  code: Schema.tag("Invalid"),
}) {}

export class CorruptError extends Schema.TaggedError<
  CorruptError,
  { readonly brand: unique symbol }
>()("CorruptError", {
  ...reasonFields,
  code: Schema.tag("Corrupt"),
}) {}

export class UnavailableError extends Schema.TaggedError<
  UnavailableError,
  { readonly brand: unique symbol }
>()("UnavailableError", {
  ...reasonFields,
  code: Schema.tag("Unavailable"),
}) {}

export class LeaseLostError extends Schema.TaggedError<
  LeaseLostError,
  { readonly brand: unique symbol }
>()("LeaseLostError", {
  ...failureFields,
  code: Schema.tag("LeaseLost"),
}) {}

export class DatabaseError extends Schema.TaggedError<
  DatabaseError,
  { readonly brand: unique symbol }
>()("DatabaseError", {
  ...reasonFields,
  code: Schema.tag("SqlError"),
}) {}

export class TimeoutError extends Schema.TaggedError<
  TimeoutError,
  { readonly brand: unique symbol }
>()("TimeoutError", {
  ...reasonFields,
  code: Schema.tag("TimeoutError"),
}) {}

export class DefectError extends Schema.TaggedError<
  DefectError,
  { readonly brand: unique symbol }
>()("DefectError", {
  ...reasonFields,
  code: Schema.tag("Defect"),
}) {}

export type Failure =
  | UnauthenticatedError
  | DeniedError
  | NotFoundError
  | TooLargeError
  | InvalidError
  | CorruptError
  | UnavailableError
  | LeaseLostError
  | DatabaseError
  | TimeoutError
  | DefectError

export const CLIENT_FAILURE_CODES = [
  "Unauthenticated",
  "Denied",
  "Invalid",
  "TooLarge",
  "NotFound",
  "Corrupt",
  "Unavailable",
  "TimeoutError",
  "Defect",
] as const

export type ClientFailureCode = (typeof CLIENT_FAILURE_CODES)[number]

export type ClientFailure = Extract<Failure, { readonly code: ClientFailureCode }>

export const FailureSchema = Schema.Struct({
  code: FailureCodeSchema,
  detail: Schema.optionalKey(Schema.String),
  reason: Schema.optionalKey(Schema.String),
})

export type FailureRecord = typeof FailureSchema.Type

const detailsOf = (record: FailureRecord) =>
  record.detail === undefined ? {} : { detail: record.detail }

const withReason = (record: FailureRecord) =>
  record.reason === undefined ? detailsOf(record) : { ...detailsOf(record), reason: record.reason }

const FAILURE_FACTORIES: { readonly [Code in FailureCode]: (record: FailureRecord) => Failure } = {
  Unauthenticated: (record) => new UnauthenticatedError(detailsOf(record)),
  Denied: (record) => new DeniedError(detailsOf(record)),
  Invalid: (record) => new InvalidError(withReason(record)),
  TooLarge: (record) => new TooLargeError(detailsOf(record)),
  NotFound: (record) => new NotFoundError(detailsOf(record)),
  Corrupt: (record) => new CorruptError(withReason(record)),
  Unavailable: (record) => new UnavailableError(withReason(record)),
  LeaseLost: (record) => new LeaseLostError(detailsOf(record)),
  SqlError: (record) => new DatabaseError(withReason(record)),
  TimeoutError: (record) => new TimeoutError(withReason(record)),
  Defect: (record) => new DefectError(withReason(record)),
}

export const failureFromRecord = (record: FailureRecord): Failure =>
  FAILURE_FACTORIES[record.code](record)

export const failureFromCode = (code: FailureCode): Failure => failureFromRecord({ code })

export const toFailureRecord = (failure: Failure): FailureRecord => ({
  code: failure.code,
  ...(failure.detail === undefined ? {} : { detail: failure.detail }),
  ...("reason" in failure ? { reason: failure.reason } : {}),
})
