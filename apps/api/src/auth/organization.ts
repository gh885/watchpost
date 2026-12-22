import { DeniedError } from "@watchpost/failure"
import { isTeamWideRole, scopesOfRole, type AuthScope } from "@watchpost/identity"
import { MembershipStore, OrganizationStore } from "@watchpost/identity/service"
import type { OrganizationId, ProjectId } from "@watchpost/projects"
import { ProjectStore } from "@watchpost/projects/service"
import { Effect, Option } from "effect"

import { readableOrganizationProjects, requireProjectsTeamAccess, teamAccess } from "./access.ts"
import { assertScope, requireFound } from "./scopes.ts"
import { authenticateCaller, authorizeCaller, bearerToken } from "./session.ts"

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
  const caller = yield* authenticateCaller(yield* bearerToken)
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
  const resolved = yield* authorizeCaller({
    caller,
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
    if (projectIds.length === 0) {
      if (Option.isSome(access.projectIds) && access.projectIds.value.length > 0) {
        return yield* new DeniedError({ detail: "token 未授权无项目资源" })
      }
      if (Option.isSome(access.userId)) {
        const userId = access.userId.value
        const role = yield* MembershipStore.use((store) =>
          store.role(access.organizationId, userId),
        )
        if (Option.isNone(role) || !isTeamWideRole(role.value)) {
          return yield* new DeniedError({ detail: "需要组织级权限" })
        }
      }
      return yield* Effect.void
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

export const filterReadableProjects = Effect.fn("auth.filterReadableProjects")(function* <
  T extends { readonly projectId: ProjectId },
>(access: OrganizationAccess, items: readonly T[]) {
  const limited =
    Option.isSome(access.projectIds) && access.projectIds.value.length > 0
      ? new Set(access.projectIds.value)
      : undefined
  const afterToken =
    limited === undefined ? items : items.filter((item) => limited.has(item.projectId))
  if (Option.isNone(access.userId) || afterToken.length === 0) return afterToken
  const projects = yield* ProjectStore
  const userId = access.userId.value
  const readable: T[] = []
  for (const item of afterToken) {
    const descriptor = yield* projects.get(item.projectId).pipe(Effect.option)
    if (Option.isNone(descriptor)) continue
    const granted = yield* teamAccess(userId, descriptor.value)
    if (!("denied" in granted)) readable.push(item)
  }
  return readable
})

export const readableOrganizationEventProjectIds = Effect.fn("auth.readableEventProjects")(
  function* (organizationId: OrganizationId) {
    const access = yield* requireOrganizationAccess(organizationId)
    yield* assertScope(access.scopes, "event:read")
    const projects = Option.isSome(access.userId)
      ? (yield* readableOrganizationProjects(access.organizationId, access.userId.value)).projects
      : yield* ProjectStore.use((store) => store.list(access.organizationId))
    const limited =
      Option.isSome(access.projectIds) && access.projectIds.value.length > 0
        ? new Set(access.projectIds.value)
        : undefined
    return (
      limited === undefined
        ? projects
        : projects.filter((project) => limited.has(project.projectId))
    ).map((project) => project.projectId)
  },
)

export const requireProjectWrite = projectScopeCheck("auth.projectWrite", "project:write")
export const requireProjectRead = projectScopeCheck("auth.projectRead", "project:read")
