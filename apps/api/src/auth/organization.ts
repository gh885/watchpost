import { DeniedError, UnauthenticatedError } from "@watchpost/failure"
import type { AuthScope } from "@watchpost/identity"
import {
  Identity,
  MembershipStore,
  OrganizationStore,
  TokenStore,
} from "@watchpost/identity/service"
import type { OrganizationId, ProjectId } from "@watchpost/projects"
import { Effect, Option } from "effect"
import { HttpServerRequest } from "effect/http"

import { requireProjectsTeamAccess, scopesOf } from "./access.ts"
import { requireFound } from "./scopes.ts"
import { bearerToken } from "./session.ts"

export type OrganizationAccess = {
  readonly organizationId: OrganizationId
  readonly slug: string
  readonly actor: string
  readonly scopes: readonly AuthScope[]
  readonly userId: Option.Option<string>
  readonly projectIds: Option.Option<readonly ProjectId[]>
}

export const requireOrganizationAccess = Effect.fn("auth.organization")(function* (
  reference: string,
) {
  const organization = yield* requireFound(
    OrganizationStore.use((store) => store.resolve(reference)),
    "组织不存在",
  )
  const makeAccess = (
    actor: string,
    scopes: readonly AuthScope[],
    userId: Option.Option<string>,
    projectIds: Option.Option<readonly ProjectId[]>,
  ): OrganizationAccess => ({
    organizationId: organization.organizationId,
    slug: organization.slug,
    actor,
    scopes,
    userId,
    projectIds,
  })
  const roleScopes = Effect.fnUntraced(function* (userId: string) {
    const role = yield* MembershipStore.use((store) =>
      store.role(organization.organizationId, userId),
    )
    if (Option.isNone(role)) return yield* new DeniedError({ detail: "不在该组织" })
    return scopesOf(role.value)
  })

  const credential = yield* bearerToken
  if (credential.length > 0) {
    const access = yield* TokenStore.use((store) => store.authorize(credential))
    const projectIds = Option.some(access.projectIds)
    if (access.subject.kind === "organization") {
      if (access.subject.organizationId !== organization.organizationId) {
        return yield* new DeniedError({ detail: "token 不属于该组织" })
      }
      return makeAccess(`token:${access.tokenId}`, access.scopes, Option.none(), projectIds)
    }
    const allowed = yield* roleScopes(access.subject.userId)
    return makeAccess(
      `user:${access.subject.userId}`,
      access.scopes.filter((scope) => allowed.includes(scope)),
      Option.some(access.subject.userId),
      projectIds,
    )
  }

  const request = yield* HttpServerRequest.HttpServerRequest
  const session = yield* Identity.use((identity) => identity.session(new Headers(request.headers)))
  if (Option.isNone(session)) return yield* new UnauthenticatedError({ detail: "缺少访问凭据" })
  const scopes = yield* roleScopes(session.value.userId)
  return makeAccess(
    `user:${session.value.userId}`,
    scopes,
    Option.some(session.value.userId),
    Option.none(),
  )
})

const projectScopeCheck = (span: string, scope: AuthScope) =>
  Effect.fn(span)(function* (access: OrganizationAccess, projectIds: readonly ProjectId[]) {
    if (!access.scopes.includes(scope)) {
      return yield* new DeniedError({ detail: `缺少 scope: ${scope}` })
    }
    if (Option.isSome(access.projectIds)) {
      const limited = access.projectIds.value
      if (limited.length > 0 && !projectIds.every((projectId) => limited.includes(projectId))) {
        return yield* new DeniedError({ detail: "token 未授权该项目" })
      }
    }
    if (Option.isSome(access.userId)) {
      yield* requireProjectsTeamAccess(access.userId.value, projectIds)
    }
    return yield* Effect.void
  })

export const requireProjectWrite = projectScopeCheck("auth.projectWrite", "project:write")
export const requireProjectRead = projectScopeCheck("auth.projectRead", "project:read")
