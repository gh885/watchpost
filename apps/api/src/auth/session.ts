import { DeniedError, UnauthenticatedError } from "@watchpost/failure"
import type { AuthScope } from "@watchpost/identity"
import {
  Identity,
  MembershipStore,
  TokenStore,
  type IdentityError,
  type TokenError,
} from "@watchpost/identity/service"
import type { OrganizationId, ProjectId } from "@watchpost/projects"
import { Effect, Option, Redacted } from "effect"
import { HttpServerRequest } from "effect/http"
import { HttpApiBuilder, HttpApiSecurity } from "effect/http-api"

export type ResolvedCredential = {
  readonly actor: string
  readonly scopes: readonly AuthScope[]
  readonly userId: Option.Option<string>
  readonly projectIds: Option.Option<readonly ProjectId[]>
}

export const bearerToken = Effect.map(
  HttpApiBuilder.securityDecode(HttpApiSecurity.bearer),
  (credential) => Redacted.value(credential),
)

export const sessionOf = Effect.fn("auth.session")(function* (detail?: string) {
  const request = yield* HttpServerRequest.HttpServerRequest
  const identity = yield* Identity
  const session = yield* identity.session(new Headers(request.headers))
  if (Option.isNone(session)) {
    return yield* detail === undefined
      ? new UnauthenticatedError()
      : new UnauthenticatedError({ detail })
  }
  return session.value
})

export const resolveCredential = Effect.fnUntraced(function* <E, R>(options: {
  readonly token: string
  readonly organizationId: OrganizationId
  readonly organizationMismatchDetail: string
  readonly userScopes: (userId: string) => Effect.Effect<readonly AuthScope[], E, R>
  readonly projectId?: ProjectId
}): Effect.fn.Return<
  ResolvedCredential,
  E | DeniedError | IdentityError | TokenError,
  R | HttpServerRequest.HttpServerRequest | Identity | TokenStore
> {
  if (options.token.length > 0) {
    const access = yield* TokenStore.use((store) => store.authorize(options.token))
    if (
      options.projectId !== undefined &&
      access.projectIds.length > 0 &&
      !access.projectIds.includes(options.projectId)
    ) {
      return yield* new DeniedError({ detail: "token 未授权该项目" })
    }
    const projectIds = Option.some(access.projectIds)
    if (access.subject.kind === "organization") {
      if (access.subject.organizationId !== options.organizationId) {
        return yield* new DeniedError({ detail: options.organizationMismatchDetail })
      }
      return {
        actor: `token:${access.tokenId}`,
        scopes: access.scopes,
        userId: Option.none(),
        projectIds,
      }
    }
    const allowed = yield* options.userScopes(access.subject.userId)
    return {
      actor: `user:${access.subject.userId}`,
      scopes: access.scopes.filter((scope) => allowed.includes(scope)),
      userId: Option.some(access.subject.userId),
      projectIds,
    }
  }

  const session = yield* sessionOf("缺少访问凭据")
  return {
    actor: `user:${session.userId}`,
    scopes: yield* options.userScopes(session.userId),
    userId: Option.some(session.userId),
    projectIds: Option.none(),
  }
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
  const role = yield* MembershipStore.use((store) => store.role(organizationId, session.userId))
  if (Option.isNone(role)) return yield* new DeniedError()
  return { role: role.value, userId: session.userId }
})
