import { CurrentProject, CurrentScopes, api, type ProjectListItem } from "@watchpost/contract"
import { DeniedError } from "@watchpost/failure"
import { roleHasScope } from "@watchpost/identity"
import { requireOrganizationTeams } from "@watchpost/identity/service"
import { Database } from "@watchpost/postgres"
import { ConfigPatch, type ProjectKey, type ProjectSummary } from "@watchpost/projects"
import { ProjectKeyStore, ProjectStore } from "@watchpost/projects/service"
import { Effect, Option } from "effect"
import { HttpApiBuilder } from "effect/http-api"

import { currentAuditContext, recordAudit, sessionActor } from "../audit/record.ts"
import { readableOrganizationProjects, requireTargetTeamMembership } from "../auth/access.ts"
import { requireFound } from "../auth/scopes.ts"
import { requireRole, sessionOf } from "../auth/session.ts"

const opt = Option.fromUndefinedOr

const projectView = (
  project: ProjectSummary,
  permissions: Pick<ProjectListItem, "canWrite" | "canAdmin">,
) => ({ ...project, ...permissions })

const keyLabel = (key: Pick<ProjectKey, "publicKey" | "name">): string =>
  Option.match(key.name, {
    onNone: () => key.publicKey,
    onSome: (name) => (name.trim() === "" ? key.publicKey : name),
  })

export const projectsHandlers = HttpApiBuilder.group(api, "projects", (handlers) =>
  Effect.gen(function* () {
    const store = yield* ProjectStore
    const keys = yield* ProjectKeyStore
    const database = yield* Database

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
        const { role, userId, email } = yield* requireRole(payload.organizationId)
        if (!roleHasScope(role, "project:write")) return yield* new DeniedError()
        yield* requireOrganizationTeams(payload.organizationId, payload.teamIds)
        yield* requireTargetTeamMembership(payload.organizationId, userId, payload.teamIds)
        const project = yield* database.transaction(
          Effect.gen(function* () {
            const created = yield* store.create({
              organizationId: payload.organizationId,
              slug: payload.slug,
              platform: opt(payload.platform),
              teamIds: payload.teamIds,
            })
            yield* recordAudit({
              organizationId: payload.organizationId,
              actor: sessionActor({ userId, email }),
              action: "project.create",
              targetType: "project",
              targetId: created.projectId,
              targetLabel: created.slug,
            })
            return created
          }),
        )
        return { ...project, canWrite: true, canAdmin: true }
      }),
      updateProject: Effect.fn("projects.update")(function* ({ payload }) {
        const projectId = yield* CurrentProject
        const context = yield* currentAuditContext
        const project = yield* store.get(projectId)
        if (payload.teamIds !== undefined) {
          yield* requireOrganizationTeams(project.organizationId, payload.teamIds)
          if (context.actor.type === "user" && Option.isSome(context.actor.id)) {
            yield* requireTargetTeamMembership(
              project.organizationId,
              context.actor.id.value,
              payload.teamIds,
            )
          }
        }
        const updated = yield* database.transaction(
          Effect.gen(function* () {
            const result = yield* store.update(projectId, {
              slug: opt(payload.slug),
              platform: opt(payload.platform),
              teamIds: opt(payload.teamIds),
            })
            if (Option.isNone(result)) return result
            yield* recordAudit({
              ...context,
              action: "project.edit",
              targetType: "project",
              targetId: result.value.projectId,
              targetLabel: result.value.slug,
            })
            return result
          }),
        )
        const scopes = yield* CurrentScopes
        return {
          ...(yield* requireFound(Effect.succeed(updated))),
          canWrite: scopes.includes("event:write"),
          canAdmin: true,
        }
      }),
      deleteProject: Effect.fn("projects.delete")(function* () {
        const projectId = yield* CurrentProject
        const context = yield* currentAuditContext
        const project = yield* store.get(projectId)
        const deleted = yield* store.remove(projectId)
        if (deleted) {
          yield* recordAudit({
            ...context,
            action: "project.delete",
            targetType: "project",
            targetId: projectId,
            targetLabel: project.slug,
          })
        }
        return { deleted }
      }, database.transaction),
      getProjectConfig: Effect.fn("projects.getConfig")(function* () {
        const projectId = yield* CurrentProject
        return yield* requireFound(store.config(projectId))
      }),
      updateProjectConfig: Effect.fn("projects.updateConfig")(function* ({ payload }) {
        const projectId = yield* CurrentProject
        const context = yield* currentAuditContext
        const hasFilterChange =
          payload.filters !== undefined && Object.keys(payload.filters).length > 0
        const updated = yield* database.transaction(
          Effect.gen(function* () {
            const project = yield* store.get(projectId)
            const result = yield* store.updateConfig(projectId, {
              projectRoot: ConfigPatch.fromOption(opt(payload.projectRoot)),
              eventQuotaPerHour: ConfigPatch.fromOption(opt(payload.eventQuotaPerHour)),
              transactionQuotaPerHour: ConfigPatch.fromOption(opt(payload.transactionQuotaPerHour)),
              allowedDomains: opt(payload.allowedDomains),
              filters: hasFilterChange ? opt(payload.filters) : Option.none(),
            })
            if (Option.isNone(result)) return result
            yield* recordAudit({
              ...context,
              action: "project.config.edit",
              targetType: "project",
              targetId: projectId,
              targetLabel: project.slug,
            })
            return result
          }),
        )
        return yield* requireFound(Effect.succeed(updated))
      }),
      listProjectKeys: Effect.fn("projects.listKeys")(function* () {
        return { keys: yield* keys.list(yield* CurrentProject) }
      }),
      createProjectKey: Effect.fn("projects.createKey")(function* ({ payload }) {
        const projectId = yield* CurrentProject
        const context = yield* currentAuditContext
        const created = yield* keys.create({ projectId, name: opt(payload.name) })
        yield* recordAudit({
          ...context,
          action: "projectKey.create",
          targetType: "projectKey",
          targetId: created.publicKey,
          targetLabel: keyLabel(created),
        })
        return created
      }, database.transaction),
      updateProjectKey: Effect.fn("projects.updateKey")(function* ({ params, payload }) {
        const projectId = yield* CurrentProject
        yield* Effect.annotateCurrentSpan({ publicKey: params.publicKey })
        const context = yield* currentAuditContext
        const updated = yield* requireFound(
          keys.update(projectId, params.publicKey, {
            name: opt(payload.name),
            enabled: opt(payload.enabled),
          }),
        )
        yield* recordAudit({
          ...context,
          action: "projectKey.edit",
          targetType: "projectKey",
          targetId: updated.publicKey,
          targetLabel: keyLabel(updated),
        })
        return updated
      }, database.transaction),
      deleteProjectKey: Effect.fn("projects.deleteKey")(function* ({ params }) {
        const projectId = yield* CurrentProject
        yield* Effect.annotateCurrentSpan({ publicKey: params.publicKey })
        const context = yield* currentAuditContext
        const removed = yield* keys.remove(projectId, params.publicKey)
        if (Option.isSome(removed)) {
          yield* recordAudit({
            ...context,
            action: "projectKey.delete",
            targetType: "projectKey",
            targetId: removed.value.publicKey,
            targetLabel: keyLabel(removed.value),
          })
        }
        return { deleted: Option.isSome(removed) }
      }, database.transaction),
    })
  }),
)
