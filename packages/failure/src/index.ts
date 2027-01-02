import { Schema, SchemaIssue } from "effect"
import { HttpApiError } from "effect/http-api"

export const PROBLEM_BASE_URL = "https://watchpost.dev/problems"

export const problemType = (slug: string) => `${PROBLEM_BASE_URL}/${slug}`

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

type FailureDetails = { readonly detail?: string; readonly reason?: string }

const failureDetails = (record: FailureDetails): FailureDetails => {
  const details: { detail?: string; reason?: string } = {}
  if (record.detail !== undefined) details.detail = record.detail
  if (record.reason !== undefined) details.reason = record.reason
  return details
}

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

export const ProblemDetailsSchema = Schema.Struct({
  type: Schema.String,
  title: Schema.String,
  status: Schema.Int,
  detail: Schema.optionalKey(Schema.String),
})

export type ProblemDetails = typeof ProblemDetailsSchema.Type

const FAILURE_FACTORIES: {
  readonly [Code in FailureCode]: new (fields?: FailureDetails) => Failure
} = {
  Unauthenticated: UnauthenticatedError,
  Denied: DeniedError,
  Invalid: InvalidError,
  TooLarge: TooLargeError,
  NotFound: NotFoundError,
  Corrupt: CorruptError,
  Unavailable: UnavailableError,
  TimeoutError,
  Defect: DefectError,
}

export const failureFromRecord = (record: FailureRecord): Failure =>
  new FAILURE_FACTORIES[record.code](failureDetails(record))

export const toFailureRecord = (failure: Failure): FailureRecord => ({
  code: failure.code,
  ...failureDetails(failure),
})

const issueMessageFormatter = SchemaIssue.makeFormatterStandardSchemaV1({
  leafHook: () => "",
  checkHook: (issue) =>
    issue.issue._tag === "InvalidValue" ? issue.issue.annotations?.message : undefined,
})

export const firstSchemaIssueMessage = (issue: SchemaIssue.Issue): string | undefined =>
  issueMessageFormatter(issue).issues.find((entry) => entry.message.length > 0)?.message
