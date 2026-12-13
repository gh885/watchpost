import { Schema } from "effect"
import { HttpApiError } from "effect/http-api"

export const PROBLEM_BASE_URL = "https://watchpost.dev/problems"

const problemType = (slug: string) => `${PROBLEM_BASE_URL}/${slug}`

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

const internalFields = {
  detail: Schema.optionalKey(Schema.String),
  cause: Schema.optionalKey(Schema.Defect()),
}

const internalReasonFields = {
  ...internalFields,
  reason: Schema.optionalKey(Schema.String),
}

const detailField = { detail: Schema.optionalKey(Schema.String) }

const reasonDetailFields = {
  detail: Schema.optionalKey(Schema.String),
  reason: Schema.optionalKey(Schema.String),
}

export class UnauthenticatedError extends HttpApiError.Problem<UnauthenticatedError>()(
  "UnauthenticatedError",
  { type: problemType("unauthenticated"), status: 401, title: "Unauthenticated" },
  detailField,
) {
  readonly code = "Unauthenticated" as const
}

export class DeniedError extends HttpApiError.Problem<DeniedError>()(
  "DeniedError",
  { type: problemType("forbidden"), status: 403, title: "Forbidden" },
  detailField,
) {
  readonly code = "Denied" as const
}

export class NotFoundError extends HttpApiError.Problem<NotFoundError>()(
  "NotFoundError",
  { type: problemType("not-found"), status: 404, title: "Not Found" },
  detailField,
) {
  readonly code = "NotFound" as const
}

export class TooLargeError extends HttpApiError.Problem<TooLargeError>()(
  "TooLargeError",
  { type: problemType("request-too-large"), status: 413, title: "Request Too Large" },
  detailField,
) {
  readonly code = "TooLarge" as const
}

export class InvalidError extends HttpApiError.Problem<InvalidError>()(
  "InvalidError",
  { type: problemType("invalid-request"), status: 400, title: "Invalid Request" },
  reasonDetailFields,
) {
  readonly code = "Invalid" as const
}

export class CorruptError extends HttpApiError.Problem<CorruptError>()(
  "CorruptError",
  { type: problemType("corrupt-data"), status: 500, title: "Corrupt Data" },
  reasonDetailFields,
) {
  readonly code = "Corrupt" as const
}

export class UnavailableError extends HttpApiError.Problem<UnavailableError>()(
  "UnavailableError",
  { type: problemType("service-unavailable"), status: 503, title: "Service Unavailable" },
  reasonDetailFields,
) {
  readonly code = "Unavailable" as const
}

export class TimeoutError extends HttpApiError.Problem<TimeoutError>()(
  "TimeoutError",
  { type: problemType("gateway-timeout"), status: 504, title: "Gateway Timeout" },
  reasonDetailFields,
) {
  readonly code = "TimeoutError" as const
}

export class DefectError extends HttpApiError.Problem<DefectError>()(
  "DefectError",
  { type: problemType("internal-error"), status: 500, title: "Internal Error" },
  reasonDetailFields,
) {
  readonly code = "Defect" as const
}

export class LeaseLostError extends Schema.TaggedError<
  LeaseLostError,
  { readonly brand: unique symbol }
>()("LeaseLostError", {
  ...internalFields,
  code: Schema.tag("LeaseLost"),
}) {}

export class DatabaseError extends Schema.TaggedError<
  DatabaseError,
  { readonly brand: unique symbol }
>()("DatabaseError", {
  ...internalReasonFields,
  code: Schema.tag("SqlError"),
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

const withCause = <A extends Failure>(failure: A, cause: unknown): A =>
  Object.assign(failure, { cause })

export const unavailable = (cause: unknown) => withCause(new UnavailableError(), cause)

export const corrupt = (cause: unknown) => withCause(new CorruptError(), cause)

export const asClientFailure = (failure: Failure): ClientFailure =>
  failure.code === "LeaseLost" || failure.code === "SqlError"
    ? withCause(
        new UnavailableError({
          ...(failure.detail === undefined ? {} : { detail: failure.detail }),
          reason: failure.code,
        }),
        failure,
      )
    : failure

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
