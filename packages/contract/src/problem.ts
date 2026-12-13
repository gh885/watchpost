import {
  type ClientFailure,
  type ClientFailureCode,
  type DatabaseError,
  type Failure,
  type LeaseLostError,
  UnavailableError,
} from "@watchpost/model"
import { Schema } from "effect"
import { HttpApiError } from "effect/http-api"

const PROBLEM_BASE_URL = "https://watchpost.dev/problems"

const problemType = (slug: string) => `${PROBLEM_BASE_URL}/${slug}`

const reasonFields = { reason: Schema.optionalKey(Schema.String) }

export class Unauthenticated extends HttpApiError.Problem<Unauthenticated>()("Unauthenticated", {
  type: problemType("unauthenticated"),
  status: 401,
  title: "Unauthenticated",
}) {}

export class Forbidden extends HttpApiError.Problem<Forbidden>()("Forbidden", {
  type: problemType("forbidden"),
  status: 403,
  title: "Forbidden",
}) {}

export class NotFound extends HttpApiError.Problem<NotFound>()("NotFound", {
  type: problemType("not-found"),
  status: 404,
  title: "Not Found",
}) {}

export class InvalidRequest extends HttpApiError.Problem<InvalidRequest>()(
  "InvalidRequest",
  { type: problemType("invalid-request"), status: 400, title: "Invalid Request" },
  reasonFields,
) {}

export class CorruptData extends HttpApiError.Problem<CorruptData>()(
  "CorruptData",
  { type: problemType("corrupt-data"), status: 500, title: "Corrupt Data" },
  reasonFields,
) {}

export class ServiceUnavailable extends HttpApiError.Problem<ServiceUnavailable>()(
  "ServiceUnavailable",
  { type: problemType("service-unavailable"), status: 503, title: "Service Unavailable" },
  reasonFields,
) {}

export class GatewayTimeout extends HttpApiError.Problem<GatewayTimeout>()(
  "GatewayTimeout",
  { type: problemType("gateway-timeout"), status: 504, title: "Gateway Timeout" },
  reasonFields,
) {}

export class InternalError extends HttpApiError.Problem<InternalError>()(
  "InternalError",
  { type: problemType("internal-error"), status: 500, title: "Internal Error" },
  reasonFields,
) {}

export class RequestTooLarge extends HttpApiError.Problem<RequestTooLarge>()("RequestTooLarge", {
  type: problemType("request-too-large"),
  status: 413,
  title: "Request Too Large",
}) {}

export class PayloadTooLarge extends HttpApiError.Problem<PayloadTooLarge>()(
  "PayloadTooLarge",
  { type: problemType("payload-too-large"), status: 413, title: "Payload Too Large" },
  { limit: Schema.Int },
) {}

export class RateLimited extends HttpApiError.Problem<RateLimited>()(
  "RateLimited",
  { type: problemType("rate-limited"), status: 429, title: "Rate Limited" },
  { limit: Schema.Int, retry_after: Schema.Int },
) {}

export class InvalidEnvelope extends HttpApiError.Problem<InvalidEnvelope>()(
  "InvalidEnvelope",
  { type: problemType("envelope-invalid"), status: 400, title: "Invalid Envelope" },
  { code: Schema.String, offset: Schema.Int },
) {}

export class InvalidPayload extends HttpApiError.Problem<InvalidPayload>()(
  "InvalidPayload",
  { type: problemType("payload-invalid"), status: 400, title: "Invalid Payload" },
  { reason: Schema.String },
) {}

export class UnsupportedProtocolVersion extends HttpApiError.Problem<UnsupportedProtocolVersion>()(
  "UnsupportedProtocolVersion",
  {
    type: problemType("unsupported-protocol-version"),
    status: 400,
    title: "Unsupported Protocol Version",
  },
  { version: Schema.String },
) {}

const PROBLEM_CLASSES = {
  Unauthenticated,
  Denied: Forbidden,
  Invalid: InvalidRequest,
  TooLarge: RequestTooLarge,
  NotFound,
  Corrupt: CorruptData,
  Unavailable: ServiceUnavailable,
  TimeoutError: GatewayTimeout,
  Defect: InternalError,
} satisfies Record<ClientFailureCode, unknown>

type ProblemOf<Code extends ClientFailureCode> = InstanceType<(typeof PROBLEM_CLASSES)[Code]>

export type Problem = ProblemOf<ClientFailureCode>

const PROBLEM_DETAILS = {
  Unauthenticated: "缺少或无效的访问凭据",
  Denied: "访问被拒绝",
  Invalid: "请求不合法",
  TooLarge: "请求体超过上限",
  NotFound: "资源不存在",
  Corrupt: "存储的数据无法解码",
  Unavailable: "依赖服务暂时不可用",
  TimeoutError: "操作超时",
  Defect: "处理过程中发生内部错误",
} satisfies Record<ClientFailureCode, string>

const detailOf = (failure: ClientFailure): string => failure.detail ?? PROBLEM_DETAILS[failure.code]

const withReason = (failure: ClientFailure, detail: string) => {
  const reason = "reason" in failure ? failure.reason : undefined
  return reason === undefined ? { detail } : { detail, reason }
}

const PROBLEM_CONSTRUCTORS: {
  readonly [Code in ClientFailureCode]: (failure: ClientFailure) => ProblemOf<Code>
} = {
  Unauthenticated: (failure) => new Unauthenticated({ detail: detailOf(failure) }),
  Denied: (failure) => new Forbidden({ detail: detailOf(failure) }),
  Invalid: (failure) => new InvalidRequest(withReason(failure, detailOf(failure))),
  TooLarge: (failure) => new RequestTooLarge({ detail: detailOf(failure) }),
  NotFound: (failure) => new NotFound({ detail: detailOf(failure) }),
  Corrupt: (failure) => new CorruptData(withReason(failure, detailOf(failure))),
  Unavailable: (failure) => new ServiceUnavailable(withReason(failure, detailOf(failure))),
  TimeoutError: (failure) => new GatewayTimeout(withReason(failure, detailOf(failure))),
  Defect: (failure) => new InternalError(withReason(failure, detailOf(failure))),
}

export function asClientFailure(failure: LeaseLostError | DatabaseError): UnavailableError
export function asClientFailure<F extends ClientFailure>(failure: F): F
export function asClientFailure(failure: Failure): ClientFailure
export function asClientFailure(failure: Failure): ClientFailure {
  return failure.code === "LeaseLost" || failure.code === "SqlError"
    ? new UnavailableError(
        failure.detail === undefined
          ? { reason: failure.code }
          : { detail: failure.detail, reason: failure.code },
      )
    : failure
}

export const toProblem = <F extends ClientFailure>(failure: F): ProblemOf<F["code"]> =>
  PROBLEM_CONSTRUCTORS[failure.code](failure) as ProblemOf<F["code"]>
