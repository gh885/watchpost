import { DeniedError, NotFoundError, UnauthenticatedError } from "@watchpost/failure"
import type { AuthScope } from "@watchpost/identity"
import {
  Identity,
  MembershipStore,
  OrganizationStore,
  TokenStore,
} from "@watchpost/identity/service"
import type { OrganizationId, ProjectId } from "@watchpost/projects"
import { ProjectStore } from "@watchpost/projects/service"
import { Effect, Option } from "effect"
import { HttpServerRequest } from "effect/http"

import { scopesOf, teamAccess } from "./access.ts"

const BEARER_PREFIX = "bearer "

const credentialOf = (headers: Readonly<Record<string, string | undefined>>): string => {
  const header = headers.authorization ?? ""
  return header.toLowerCase().startsWith(BEARER_PREFIX)
    ? header.slice(BEARER_PREFIX.length).trim()
    : ""
}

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
  const organizations = yield* OrganizationStore
  const found = yield* organizations.resolve(reference)
  if (Option.isNone(found)) return yield* new NotFoundError({ detail: "组织不存在" })
  const organization = found.value
  const request = yield* HttpServerRequest.HttpServerRequest
  const credential = credentialOf(request.headers)

  if (credential.length > 0) {
    const tokens = yield* TokenStore
    const access = yield* tokens.authorize(credential)
    const subject = access.subject
    if (subject.kind === "organization") {
      if (subject.organizationId !== organization.organizationId)
        return yield* new DeniedError({ detail: "token 不属于该组织" })
      return {
        organizationId: organization.organizationId,
        slug: organization.slug,
        actor: `token:${access.tokenId}`,
        scopes: access.scopes,
        userId: Option.none(),
        projectIds: Option.some(access.projectIds),
      } satisfies OrganizationAccess
    }
    const memberships = yield* MembershipStore
    const role = yield* memberships.role(organization.organizationId, subject.userId)
    if (Option.isNone(role)) return yield* new DeniedError({ detail: "不在该组织" })
    const allowed = scopesOf(role.value)
    return {
      organizationId: organization.organizationId,
      slug: organization.slug,
      actor: `user:${subject.userId}`,
      scopes: access.scopes.filter((scope) => allowed.includes(scope)),
      userId: Option.some(subject.userId),
      projectIds: Option.some(access.projectIds),
    } satisfies OrganizationAccess
  }

  const identity = yield* Identity
  const session = yield* identity.session(new Headers(request.headers))
  if (Option.isNone(session)) return yield* new UnauthenticatedError({ detail: "缺少访问凭据" })
  const memberships = yield* MembershipStore
  const role = yield* memberships.role(organization.organizationId, session.value.userId)
  if (Option.isNone(role)) return yield* new DeniedError({ detail: "不在该组织" })
  return {
    organizationId: organization.organizationId,
    slug: organization.slug,
    actor: `user:${session.value.userId}`,
    scopes: scopesOf(role.value),
    userId: Option.some(session.value.userId),
    projectIds: Option.none(),
  } satisfies OrganizationAccess
})

const requireProjectScope = Effect.fnUntraced(function* (
  access: OrganizationAccess,
  projectIds: readonly ProjectId[],
  scope: AuthScope,
) {
  if (!access.scopes.includes(scope)) {
    return yield* new DeniedError({ detail: `缺少 scope: ${scope}` })
  }
  if (Option.isSome(access.projectIds)) {
    const limited = access.projectIds.value
    if (limited.length > 0 && !projectIds.every((projectId) => limited.includes(projectId)))
      return yield* new DeniedError({ detail: "token 未授权该项目" })
  }
  if (Option.isSome(access.userId)) {
    const userId = access.userId.value
    const projects = yield* ProjectStore
    for (const projectId of projectIds) {
      const descriptor = yield* projects.get(projectId)
      const granted = yield* teamAccess(userId, descriptor)
      if ("denied" in granted) return yield* new DeniedError({ detail: "不在项目所属 team" })
    }
  }
  return yield* Effect.void
})

export const requireProjectWrite = Effect.fn("auth.projectWrite")(function* (
  access: OrganizationAccess,
  projectIds: readonly ProjectId[],
) {
  yield* requireProjectScope(access, projectIds, "project:write")
})

export const requireProjectRead = Effect.fn("auth.projectRead")(function* (
  access: OrganizationAccess,
  projectIds: readonly ProjectId[],
) {
  yield* requireProjectScope(access, projectIds, "project:read")
})
