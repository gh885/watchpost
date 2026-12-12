import { Forbidden, toProblem, Unauthenticated } from "@watchpost/contract"
import { Identity } from "@watchpost/identity"
import { Effect, Option } from "effect"
import { HttpServerRequest } from "effect/http"

const BEARER = /^Bearer (.+)$/iu

const bearerOf = (request: HttpServerRequest.HttpServerRequest): Option.Option<string> =>
  Option.fromUndefinedOr(BEARER.exec(request.headers.authorization ?? "")?.[1])

const requireSession = Effect.fn("api.requireSession")(function* () {
  const request = yield* HttpServerRequest.HttpServerRequest
  const identity = yield* Identity
  const session = yield* identity
    .session(new Headers(request.headers as Record<string, string>))
    .pipe(Effect.mapError(toProblem))
  if (Option.isNone(session)) return yield* new Unauthenticated({})
  return session.value
})

export const requireSessionOnly = Effect.fn("api.requireSessionOnly")(function* () {
  const request = yield* HttpServerRequest.HttpServerRequest
  if (Option.isSome(bearerOf(request))) {
    return yield* new Forbidden({ detail: "token 不能用于签发或吊销 token" })
  }
  return yield* requireSession()
})
