import { DeniedError } from "@watchpost/failure"
import { scopesOfRole, type AuthScope } from "@watchpost/identity"
import { MembershipStore, OrganizationStore } from "@watchpost/identity/service"
import type { OrganizationId, ProjectId } from "@watchpost/projects"
import { Effect, Option } from "effect"

import { requireProjectsTeamAccess } from "./access.ts"
import { assertScope, requireFound } from "./scopes.ts"
import { bearerToken, resolveCredential } from "./session.ts"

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
  const roleScopes = Effect.fnUntraced(function* (userId: string) {
    const role = yield* MembershipStore.use((store) =>
      store.role(organization.organizationId, userId),
    )
    if (Option.isNone(role)) return yield* new DeniedError({ detail: "不在该组织" })
    return scopesOfRole(role.value)
  })
  const resolved = yield* resolveCredential({
    token: yield* bearerToken,
    organizationId: organization.organizationId,
    organizationMismatchDetail: "token 不属于该组织",
    userScopes: roleScopes,
  })
  return {
    organizationId: organization.organizationId,
    slug: organization.slug,
    ...resolved,
  } satisfies OrganizationAccess
})

const projectScopeCheck = (span: string, scope: AuthScope) =>
  Effect.fn(span)(function* (access: OrganizationAccess, projectIds: readonly ProjectId[]) {
    yield* assertScope(access.scopes, scope)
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
