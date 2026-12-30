import { CurrentScopes, api, type ProjectListItem } from "@watchpost/contract"
import { DeniedError, InvalidError } from "@watchpost/failure"
import { roleHasScope } from "@watchpost/identity"
import { requireOrganizationTeams } from "@watchpost/identity/service"
import { Database } from "@watchpost/postgres"
import { ConfigPatch, type ProjectKey, type ProjectSummary } from "@watchpost/projects"
import { ProjectKeyStore, ProjectStore } from "@watchpost/projects/service"
import { Effect, Option } from "effect"
import { HttpApiBuilder } from "effect/http-api"

import { currentAuditContext, recordAudit, sessionActor } from "../audit/record.ts"
import { readableOrganizationProjects, requireTargetTeamMembership } from "../auth/access.ts"
import { requireFound, requireProject } from "../auth/scopes.ts"
import { requireRole, sessionOf } from "../auth/session.ts"

const opt = Option.fromUndefinedOr

const projectView = (
  project: ProjectSummary,
  permissions: Pick<ProjectListItem, "canWrite" | "canAdmin">,
) => ({ ...project, ...permissions })

const requireAnyDefined = (...values: readonly unknown[]) =>
  values.every((value) => value === undefined)
    ? Effect.fail(new InvalidError({ detail: "没有需要修改的字段" }))
    : Effect.void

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
      updateProject: Effect.fn("projects.update")(function* ({ params, payload }) {
        yield* requireProject("project:write")
        yield* requireAnyDefined(payload.slug, payload.platform, payload.teamIds)
        const context = yield* currentAuditContext
        const project = yield* store.get(params.projectId)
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
            const result = yield* store.update(params.projectId, {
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
      deleteProject: Effect.fn("projects.delete")(function* ({ params }) {
        yield* requireProject("project:write")
        const context = yield* currentAuditContext
        const deleted = yield* database.transaction(
          Effect.gen(function* () {
            const project = yield* store.get(params.projectId)
            const removed = yield* store.remove(params.projectId)
            if (removed) {
              yield* recordAudit({
                ...context,
                action: "project.delete",
                targetType: "project",
                targetId: params.projectId,
                targetLabel: project.slug,
              })
            }
            return removed
          }),
        )
        return { deleted }
      }),
      getProjectConfig: Effect.fn("projects.getConfig")(function* () {
        const projectId = yield* requireProject("project:read")
        return yield* requireFound(store.config(projectId))
      }),
      updateProjectConfig: Effect.fn("projects.updateConfig")(function* ({ payload }) {
        const projectId = yield* requireProject("project:write")
        const context = yield* currentAuditContext
        const hasFilterChange =
          payload.filters !== undefined && Object.keys(payload.filters).length > 0
        yield* requireAnyDefined(
          payload.projectRoot,
          payload.eventQuotaPerHour,
          payload.transactionQuotaPerHour,
          payload.allowedDomains,
          hasFilterChange ? payload.filters : undefined,
        )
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
        return { keys: yield* keys.list(yield* requireProject("project:read")) }
      }),
      createProjectKey: Effect.fn("projects.createKey")(function* ({ payload }) {
        const projectId = yield* requireProject("project:write")
        const context = yield* currentAuditContext
        return yield* database.transaction(
          Effect.gen(function* () {
            const created = yield* keys.create({ projectId, name: opt(payload.name) })
            yield* recordAudit({
              ...context,
              action: "projectKey.create",
              targetType: "projectKey",
              targetId: created.publicKey,
              targetLabel: keyLabel(created),
            })
            return created
          }),
        )
      }),
      updateProjectKey: Effect.fn("projects.updateKey")(function* ({ params, payload }) {
        yield* requireProject("project:write")
        yield* requireAnyDefined(payload.name, payload.enabled)
        yield* Effect.annotateCurrentSpan({ publicKey: params.publicKey })
        const context = yield* currentAuditContext
        const updated = yield* database.transaction(
          Effect.gen(function* () {
            const result = yield* keys.update(params.projectId, params.publicKey, {
              name: opt(payload.name),
              enabled: opt(payload.enabled),
            })
            if (Option.isNone(result)) return result
            yield* recordAudit({
              ...context,
              action: "projectKey.edit",
              targetType: "projectKey",
              targetId: result.value.publicKey,
              targetLabel: keyLabel(result.value),
            })
            return result
          }),
        )
        return yield* requireFound(Effect.succeed(updated))
      }),
      deleteProjectKey: Effect.fn("projects.deleteKey")(function* ({ params }) {
        yield* requireProject("project:write")
        yield* Effect.annotateCurrentSpan({ publicKey: params.publicKey })
        const context = yield* currentAuditContext
        const deleted = yield* database.transaction(
          Effect.gen(function* () {
            const existing = (yield* keys.list(params.projectId)).find(
              (key) => key.publicKey === params.publicKey,
            )
            const removed = yield* keys.remove(params.projectId, params.publicKey)
            if (removed) {
              yield* recordAudit({
                ...context,
                action: "projectKey.delete",
                targetType: "projectKey",
                targetId: params.publicKey,
                targetLabel: existing === undefined ? params.publicKey : keyLabel(existing),
              })
            }
            return removed
          }),
        )
        return { deleted }
      }),
    })
  }),
)
