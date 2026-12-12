import type { Failure, FailureCode } from "@watchpost/model"
import { Effect, Schema } from "effect"
import { HttpApiError } from "effect/http-api"

const PROBLEM_EXTENSIONS = {
  context: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
}

const PROBLEM_BASE_URL = "https://watchpost.dev/problems"

const problemType = (slug: string) => `${PROBLEM_BASE_URL}/${slug}`

export class Unauthenticated extends HttpApiError.Problem<Unauthenticated>()(
  "Unauthenticated",
  { type: problemType("unauthenticated"), status: 401, title: "Unauthenticated" },
  PROBLEM_EXTENSIONS,
) {}

export class Forbidden extends HttpApiError.Problem<Forbidden>()(
  "Forbidden",
  { type: problemType("forbidden"), status: 403, title: "Forbidden" },
  PROBLEM_EXTENSIONS,
) {}

export class InvalidRequest extends HttpApiError.Problem<InvalidRequest>()(
  "InvalidRequest",
  { type: problemType("invalid-request"), status: 400, title: "Invalid Request" },
  PROBLEM_EXTENSIONS,
) {}

export class RequestTooLarge extends HttpApiError.Problem<RequestTooLarge>()(
  "RequestTooLarge",
  { type: problemType("request-too-large"), status: 413, title: "Request Too Large" },
  PROBLEM_EXTENSIONS,
) {}

export class RateLimited extends HttpApiError.Problem<RateLimited>()(
  "RateLimited",
  { type: problemType("rate-limited"), status: 429, title: "Rate Limited" },
  PROBLEM_EXTENSIONS,
) {}

export class NotFound extends HttpApiError.Problem<NotFound>()(
  "NotFound",
  { type: problemType("not-found"), status: 404, title: "Not Found" },
  PROBLEM_EXTENSIONS,
) {}

export class CorruptData extends HttpApiError.Problem<CorruptData>()(
  "CorruptData",
  { type: problemType("corrupt-data"), status: 500, title: "Corrupt Data" },
  PROBLEM_EXTENSIONS,
) {}

export class ServiceUnavailable extends HttpApiError.Problem<ServiceUnavailable>()(
  "ServiceUnavailable",
  { type: problemType("service-unavailable"), status: 503, title: "Service Unavailable" },
  PROBLEM_EXTENSIONS,
) {}

export class GatewayTimeout extends HttpApiError.Problem<GatewayTimeout>()(
  "GatewayTimeout",
  { type: problemType("gateway-timeout"), status: 504, title: "Gateway Timeout" },
  PROBLEM_EXTENSIONS,
) {}

export class InternalError extends HttpApiError.Problem<InternalError>()(
  "InternalError",
  { type: problemType("internal-error"), status: 500, title: "Internal Error" },
  PROBLEM_EXTENSIONS,
) {}

const PROBLEM_CLASSES = {
  Unauthenticated,
  Denied: Forbidden,
  Invalid: InvalidRequest,
  TooLarge: RequestTooLarge,
  NotFound,
  Corrupt: CorruptData,
  Unavailable: ServiceUnavailable,
  LeaseLost: ServiceUnavailable,
  SqlError: ServiceUnavailable,
  TimeoutError: GatewayTimeout,
  Defect: InternalError,
} satisfies Record<FailureCode, unknown>

type ProblemOf<Code extends FailureCode> = InstanceType<(typeof PROBLEM_CLASSES)[Code]>

export type Problem = ProblemOf<FailureCode>

type ProblemFields = {
  readonly detail: string
  readonly context?: Record<string, unknown>
}

const PROBLEM_DEFINITIONS: {
  readonly [Code in FailureCode]: {
    readonly create: (fields: ProblemFields) => ProblemOf<Code>
    readonly detail: string
  }
} = {
  Unauthenticated: {
    create: (fields) => new Unauthenticated(fields),
    detail: "缺少或无效的访问凭据",
  },
  Denied: {
    create: (fields) => new Forbidden(fields),
    detail: "访问被拒绝",
  },
  Invalid: {
    create: (fields) => new InvalidRequest(fields),
    detail: "请求不合法",
  },
  TooLarge: {
    create: (fields) => new RequestTooLarge(fields),
    detail: "请求体超过上限",
  },
  NotFound: {
    create: (fields) => new NotFound(fields),
    detail: "资源不存在",
  },
  Corrupt: {
    create: (fields) => new CorruptData(fields),
    detail: "存储的数据无法解码",
  },
  Unavailable: {
    create: (fields) => new ServiceUnavailable(fields),
    detail: "依赖服务暂时不可用",
  },
  LeaseLost: {
    create: (fields) => new ServiceUnavailable(fields),
    detail: "任务租约已失效",
  },
  SqlError: {
    create: (fields) => new ServiceUnavailable(fields),
    detail: "数据库暂时不可用",
  },
  TimeoutError: {
    create: (fields) => new GatewayTimeout(fields),
    detail: "操作超时",
  },
  Defect: {
    create: (fields) => new InternalError(fields),
    detail: "处理过程中发生内部错误",
  },
}

export const toProblem = <Code extends FailureCode>(failure: {
  readonly code: Code
  readonly context?: Record<string, unknown>
}): ProblemOf<Code> =>
  PROBLEM_DEFINITIONS[failure.code].create({
    detail: PROBLEM_DEFINITIONS[failure.code].detail,
    ...(failure.context === undefined ? {} : { context: failure.context }),
  })

export const asProblems = <A, E extends Failure, R>(
  effect: Effect.Effect<A, E, R>,
): Effect.Effect<A, ProblemOf<E["code"]>, R> =>
  Effect.mapError(
    effect,
    (failure) =>
      toProblem({
        code: failure.code,
        ...(failure.context === undefined ? {} : { context: failure.context }),
      }) as ProblemOf<E["code"]>,
  )
