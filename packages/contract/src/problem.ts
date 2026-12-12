import type { FailureCode } from "@watchpost/model"
import { Schema } from "effect"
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

const PROBLEM_CONSTRUCTORS: {
  readonly [Code in FailureCode]: new (fields: ProblemFields) => ProblemOf<Code>
} = PROBLEM_CLASSES

const PROBLEM_DETAILS = {
  Unauthenticated: "缺少或无效的访问凭据",
  Denied: "访问被拒绝",
  Invalid: "请求不合法",
  TooLarge: "请求体超过上限",
  NotFound: "资源不存在",
  Corrupt: "存储的数据无法解码",
  Unavailable: "依赖服务暂时不可用",
  LeaseLost: "任务租约已失效",
  SqlError: "数据库暂时不可用",
  TimeoutError: "操作超时",
  Defect: "处理过程中发生内部错误",
} satisfies Record<FailureCode, string>

export const toProblem = <Code extends FailureCode>(failure: {
  readonly code: Code
  readonly context?: Record<string, unknown>
}): ProblemOf<Code> =>
  new PROBLEM_CONSTRUCTORS[failure.code]({
    detail: PROBLEM_DETAILS[failure.code],
    ...(failure.context === undefined ? {} : { context: failure.context }),
  })
