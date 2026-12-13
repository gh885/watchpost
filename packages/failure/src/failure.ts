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
  "TimeoutError",
  "Defect",
] as const

export type FailureCode = (typeof FAILURE_CODE_VALUES)[number]

export const FailureCodeSchema = Schema.Literals(FAILURE_CODE_VALUES)

const failureFields = {
  detail: Schema.optionalKey(Schema.String),
  reason: Schema.optionalKey(Schema.String),
}

const failureDetails = (record: FailureRecord) => ({
  ...(record.detail === undefined ? {} : { detail: record.detail }),
  ...(record.reason === undefined ? {} : { reason: record.reason }),
})

export class UnauthenticatedError extends HttpApiError.Problem<UnauthenticatedError>()(
  "UnauthenticatedError",
  { type: problemType("unauthenticated"), status: 401, title: "Unauthenticated" },
  failureFields,
) {
  readonly code = "Unauthenticated" as const
}

export class DeniedError extends HttpApiError.Problem<DeniedError>()(
  "DeniedError",
  { type: problemType("forbidden"), status: 403, title: "Forbidden" },
  failureFields,
) {
  readonly code = "Denied" as const
}

export class InvalidError extends HttpApiError.Problem<InvalidError>()(
  "InvalidError",
  { type: problemType("invalid-request"), status: 400, title: "Invalid Request" },
  failureFields,
) {
  readonly code = "Invalid" as const
}

export class TooLargeError extends HttpApiError.Problem<TooLargeError>()(
  "TooLargeError",
  { type: problemType("request-too-large"), status: 413, title: "Request Too Large" },
  failureFields,
) {
  readonly code = "TooLarge" as const
}

export class NotFoundError extends HttpApiError.Problem<NotFoundError>()(
  "NotFoundError",
  { type: problemType("not-found"), status: 404, title: "Not Found" },
  failureFields,
) {
  readonly code = "NotFound" as const
}

export class CorruptError extends HttpApiError.Problem<CorruptError>()(
  "CorruptError",
  { type: problemType("corrupt-data"), status: 500, title: "Corrupt Data" },
  failureFields,
) {
  readonly code = "Corrupt" as const
}

export class UnavailableError extends HttpApiError.Problem<UnavailableError>()(
  "UnavailableError",
  { type: problemType("service-unavailable"), status: 503, title: "Service Unavailable" },
  failureFields,
) {
  readonly code = "Unavailable" as const
}

export class TimeoutError extends HttpApiError.Problem<TimeoutError>()(
  "TimeoutError",
  { type: problemType("gateway-timeout"), status: 504, title: "Gateway Timeout" },
  failureFields,
) {
  readonly code = "TimeoutError" as const
}

export class DefectError extends HttpApiError.Problem<DefectError>()(
  "DefectError",
  { type: problemType("internal-error"), status: 500, title: "Internal Error" },
  failureFields,
) {
  readonly code = "Defect" as const
}

export type Failure =
  | UnauthenticatedError
  | DeniedError
  | InvalidError
  | TooLargeError
  | NotFoundError
  | CorruptError
  | UnavailableError
  | TimeoutError
  | DefectError

export const FailureSchema = Schema.Struct({
  code: FailureCodeSchema,
  detail: Schema.optionalKey(Schema.String),
  reason: Schema.optionalKey(Schema.String),
})

export type FailureRecord = typeof FailureSchema.Type

const FAILURE_FACTORIES: { readonly [Code in FailureCode]: (record: FailureRecord) => Failure } = {
  Unauthenticated: (record) => new UnauthenticatedError(failureDetails(record)),
  Denied: (record) => new DeniedError(failureDetails(record)),
  Invalid: (record) => new InvalidError(failureDetails(record)),
  TooLarge: (record) => new TooLargeError(failureDetails(record)),
  NotFound: (record) => new NotFoundError(failureDetails(record)),
  Corrupt: (record) => new CorruptError(failureDetails(record)),
  Unavailable: (record) => new UnavailableError(failureDetails(record)),
  TimeoutError: (record) => new TimeoutError(failureDetails(record)),
  Defect: (record) => new DefectError(failureDetails(record)),
}

export const failureFromRecord = (record: FailureRecord): Failure =>
  FAILURE_FACTORIES[record.code](record)

export const toFailureRecord = (failure: Failure): FailureRecord => ({
  code: failure.code,
  ...(failure.detail === undefined ? {} : { detail: failure.detail }),
  ...(failure.reason === undefined ? {} : { reason: failure.reason }),
})
