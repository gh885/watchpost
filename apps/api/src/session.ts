import { DeniedError, UnauthenticatedError } from "@watchpost/model"
import { Identity, MembershipStore } from "@watchpost/identity"
import type { OrganizationId } from "@watchpost/projects"
import { Effect, Option } from "effect"
import { HttpServerRequest } from "effect/http"

const BEARER = /^Bearer (.+)$/iu

export const bearerOf = (headers: Record<string, string>): Option.Option<string> =>
  Option.fromUndefinedOr(BEARER.exec(headers.authorization ?? "")?.[1])

export const sessionOf = Effect.fn("api.sessionOf")(function* () {
  const request = yield* HttpServerRequest.HttpServerRequest
  const identity = yield* Identity
  const session = yield* identity.session(new Headers(request.headers))
  if (Option.isNone(session)) return yield* new UnauthenticatedError()
  return session.value
})

export const requireSessionOnly = Effect.fn("api.requireSessionOnly")(function* () {
  const request = yield* HttpServerRequest.HttpServerRequest
  if (Option.isSome(bearerOf(request.headers))) {
    return yield* new DeniedError({ detail: "token 不能用于签发或吊销 token" })
  }
  return yield* sessionOf()
})

export const requireRole = Effect.fn("api.requireRole")(function* (organizationId: OrganizationId) {
  const session = yield* sessionOf()
  const memberships = yield* MembershipStore
  const role = yield* memberships.role(organizationId, session.userId)
  if (Option.isNone(role)) return yield* new DeniedError()
  return { role: role.value, userId: session.userId }
})
