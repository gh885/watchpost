import { DeniedError, UnauthenticatedError } from "@watchpost/failure"
import { Identity, MembershipStore } from "@watchpost/identity/service"
import type { OrganizationId } from "@watchpost/projects"
import { Effect, Option, Redacted } from "effect"
import { HttpServerRequest } from "effect/http"
import { HttpApiBuilder, HttpApiSecurity } from "effect/http-api"

const bearerToken = Effect.map(
  HttpApiBuilder.securityDecode(HttpApiSecurity.bearer),
  (credential) => Redacted.value(credential),
)

export const sessionOf = Effect.fn("auth.session")(function* () {
  const request = yield* HttpServerRequest.HttpServerRequest
  const identity = yield* Identity
  const session = yield* identity.session(new Headers(request.headers))
  if (Option.isNone(session)) return yield* new UnauthenticatedError()
  return session.value
})

export const requireSessionOnly = Effect.fn("auth.sessionOnly")(function* () {
  if ((yield* bearerToken) !== "") {
    return yield* new DeniedError({ detail: "token 不能用于签发或吊销 token" })
  }
  return yield* sessionOf()
})

export const requireRole = Effect.fn("auth.requireRole")(function* (
  organizationId: OrganizationId,
) {
  const session = yield* sessionOf()
  const memberships = yield* MembershipStore
  const role = yield* memberships.role(organizationId, session.userId)
  if (Option.isNone(role)) return yield* new DeniedError()
  return { role: role.value, userId: session.userId }
})
