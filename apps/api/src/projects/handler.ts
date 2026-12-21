import { CurrentActor, CurrentScopes, api } from "@watchpost/contract"
import { DeniedError, InvalidError } from "@watchpost/failure"
import { isTeamWideRole, roleHasScope } from "@watchpost/identity"
import { MembershipStore, requireOrganizationTeams } from "@watchpost/identity/service"
import type { OrganizationId, ProjectSummary, TeamId } from "@watchpost/projects"
import { ProjectKeyStore, ProjectStore } from "@watchpost/projects/service"
import { Effect, Option } from "effect"
import { HttpApiBuilder } from "effect/http-api"

import { readableOrganizationProjects } from "../auth/access.ts"
import { requireFound, requireProject } from "../auth/scopes.ts"
import { requireRole, sessionOf } from "../auth/session.ts"

const opt = Option.fromUndefinedOr

const projectView = (
  project: ProjectSummary,
  permissions: { readonly canWrite: boolean; readonly canAdmin: boolean },
) => ({ ...project, ...permissions })

const requireAnyDefined = (...values: readonly unknown[]) =>
  values.every((value) => value === undefined)
    ? Effect.fail(new InvalidError({ detail: "没有需要修改的字段" }))
    : Effect.void

const requireTargetTeamMembership = Effect.fnUntraced(function* (
  organizationId: OrganizationId,
  userId: string,
  teamIds: readonly TeamId[],
) {
  const memberships = yield* MembershipStore
  const role = yield* memberships.role(organizationId, userId)
  if (Option.isNone(role)) return yield* new DeniedError()
  if (isTeamWideRole(role.value)) return yield* Effect.void
  const unique = [...new Set(teamIds)]
  const memberTeams = yield* memberships.teams(userId, unique)
  if (memberTeams.size !== unique.length) {
    return yield* new DeniedError({ detail: "只能关联所属 team" })
  }
  return yield* Effect.void
})

export const projectsHandlers = HttpApiBuilder.group(api, "projects", (handlers) =>
  Effect.gen(function* () {
    const store = yield* ProjectStore
    const keys = yield* ProjectKeyStore

    return handlers.handleAll({
      listProjects: Effect.fn("projects.list")(function* ({ query }) {
        const session = yield* sessionOf()
        const { role, projects } = yield* readableOrganizationProjects(
          query.organizationId,
          session.userId,
        )
        const perms = {
          canWrite: roleHasScope(role, "event:write"),
          canAdmin: roleHasScope(role, "project:write"),
        }
        return { projects: projects.map((project) => projectView(project, perms)) }
      }),
      createProject: Effect.fn("projects.create")(function* ({ payload }) {
        const { role, userId } = yield* requireRole(payload.organizationId)
        if (!roleHasScope(role, "project:write")) return yield* new DeniedError()
        yield* requireOrganizationTeams(payload.organizationId, payload.teamIds)
        yield* requireTargetTeamMembership(payload.organizationId, userId, payload.teamIds)
        const project = yield* store.create({
          organizationId: payload.organizationId,
          slug: payload.slug,
          platform: opt(payload.platform),
          teamIds: payload.teamIds,
        })
        return { ...project, canWrite: true, canAdmin: true }
      }),
      updateProject: Effect.fn("projects.update")(function* ({ params, payload }) {
        yield* requireProject("project:write")
        yield* requireAnyDefined(payload.slug, payload.platform, payload.teamIds)
        const project = yield* store.get(params.projectId)
        if (payload.teamIds !== undefined) {
          yield* requireOrganizationTeams(project.organizationId, payload.teamIds)
          const actor = yield* CurrentActor
          if (actor.startsWith("user:")) {
            yield* requireTargetTeamMembership(
              project.organizationId,
              actor.slice(5),
              payload.teamIds,
            )
          }
        }
        const updated = yield* requireFound(
          store.update(params.projectId, {
            slug: opt(payload.slug),
            platform: opt(payload.platform),
            teamIds: opt(payload.teamIds),
          }),
        )
        const scopes = yield* CurrentScopes
        return { ...updated, canWrite: scopes.includes("event:write"), canAdmin: true }
      }),
      deleteProject: Effect.fn("projects.delete")(function* ({ params }) {
        yield* requireProject("project:write")
        return { deleted: yield* store.remove(params.projectId) }
      }),
      getProjectConfig: Effect.fn("projects.getConfig")(function* () {
        const projectId = yield* requireProject("project:read")
        return yield* requireFound(store.config(projectId))
      }),
      updateProjectConfig: Effect.fn("projects.updateConfig")(function* ({ payload }) {
        const projectId = yield* requireProject("project:write")
        yield* requireAnyDefined(
          payload.projectRoot,
          payload.eventQuotaPerHour,
          payload.transactionQuotaPerHour,
        )
        return yield* requireFound(
          store.updateConfig(projectId, {
            projectRoot: opt(payload.projectRoot),
            eventQuotaPerHour: opt(payload.eventQuotaPerHour),
            transactionQuotaPerHour: opt(payload.transactionQuotaPerHour),
          }),
        )
      }),
      listProjectKeys: Effect.fn("projects.listKeys")(function* () {
        return { keys: yield* keys.list(yield* requireProject("project:read")) }
      }),
      createProjectKey: Effect.fn("projects.createKey")(function* ({ payload }) {
        const projectId = yield* requireProject("project:write")
        return yield* keys.create({ projectId, name: opt(payload.name) })
      }),
      updateProjectKey: Effect.fn("projects.updateKey")(function* ({ params, payload }) {
        yield* requireProject("project:write")
        yield* requireAnyDefined(payload.name, payload.enabled)
        yield* Effect.annotateCurrentSpan({ publicKey: params.publicKey })
        return yield* requireFound(
          keys.update(params.projectId, params.publicKey, {
            name: opt(payload.name),
            enabled: opt(payload.enabled),
          }),
        )
      }),
      deleteProjectKey: Effect.fn("projects.deleteKey")(function* ({ params }) {
        yield* requireProject("project:write")
        yield* Effect.annotateCurrentSpan({ publicKey: params.publicKey })
        return { deleted: yield* keys.remove(params.projectId, params.publicKey) }
      }),
    })
  }),
)
