import { CurrentScopes, api, type ProjectListItem } from "@watchpost/contract"
import { DeniedError } from "@watchpost/failure"
import { roleHasScope } from "@watchpost/identity"
import { requireOrganizationTeams } from "@watchpost/identity/db"
import { Database } from "@watchpost/postgres"
import { ConfigPatch, type ProjectKey, type ProjectSummary } from "@watchpost/projects"
import { ProjectKeyStore, ProjectStore } from "@watchpost/projects/db"
import { Effect, Option } from "effect"
import { HttpApiBuilder } from "effect/http-api"

import { auditMutation, auditProjectChildMutation } from "../audit/mutation.ts"
import { currentAuditContext, recordAudit, sessionActor } from "../audit/record.ts"
import { readableOrganizationProjects, requireTargetTeamMembership } from "../auth/access.ts"
import { requireFound } from "../auth/scopes.ts"
import { requireRole, sessionOf } from "../auth/session.ts"
import { disableProject } from "./disable.ts"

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
              platform: Option.fromUndefinedOr(payload.platform),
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
      updateProject: Effect.fn("projects.update")(function* ({ params: { projectId }, payload }) {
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
        const updated = yield* auditMutation(
          requireFound(
            store.update(projectId, {
              slug: Option.fromUndefinedOr(payload.slug),
              platform: Option.fromUndefinedOr(payload.platform),
              teamIds: Option.fromUndefinedOr(payload.teamIds),
            }),
          ),
          (result) => ({
            action: "project.edit",
            targetType: "project",
            targetId: result.projectId,
            targetLabel: result.slug,
          }),
        )
        const scopes = yield* CurrentScopes
        return {
          ...updated,
          canWrite: scopes.includes("event:write"),
          canAdmin: true,
        }
      }),
      deleteProject: Effect.fn("projects.delete")(function* ({ params: { projectId } }) {
        const context = yield* currentAuditContext
        const removed = yield* disableProject(projectId)
        if (Option.isSome(removed)) {
          yield* recordAudit({
            ...context,
            action: "project.delete",
            targetType: "project",
            targetId: projectId,
            targetLabel: removed.value.slug,
          })
        }
        return { deleted: Option.isSome(removed) }
      }, database.transaction),
      getProjectConfig: Effect.fn("projects.getConfig")(function* ({ params: { projectId } }) {
        return yield* requireFound(store.config(projectId))
      }),
      updateProjectConfig: Effect.fn("projects.updateConfig")(function* ({
        params: { projectId },
        payload,
      }) {
        const hasFilterChange =
          payload.filters !== undefined && Object.keys(payload.filters).length > 0
        const updated = yield* auditMutation(
          Effect.gen(function* () {
            const project = yield* store.get(projectId)
            const config = yield* requireFound(
              store.updateConfig(projectId, {
                projectRoot: ConfigPatch.fromOption(Option.fromUndefinedOr(payload.projectRoot)),
                eventQuotaPerHour: ConfigPatch.fromOption(
                  Option.fromUndefinedOr(payload.eventQuotaPerHour),
                ),
                transactionQuotaPerHour: ConfigPatch.fromOption(
                  Option.fromUndefinedOr(payload.transactionQuotaPerHour),
                ),
                allowedDomains: Option.fromUndefinedOr(payload.allowedDomains),
                filters: hasFilterChange ? Option.fromUndefinedOr(payload.filters) : Option.none(),
              }),
            )
            return { config, slug: project.slug }
          }),
          ({ slug }) => ({
            action: "project.config.edit",
            targetType: "project",
            targetId: projectId,
            targetLabel: slug,
          }),
        )
        return updated.config
      }),
      listProjectKeys: Effect.fn("projects.listKeys")(function* ({ params: { projectId } }) {
        return { keys: yield* keys.list(projectId) }
      }),
      createProjectKey: Effect.fn("projects.createKey")(function* ({
        params: { projectId },
        payload,
      }) {
        return yield* auditProjectChildMutation(
          projectId,
          keys.create({ projectId, name: Option.fromUndefinedOr(payload.name) }),
          (created) => ({
            action: "projectKey.create",
            targetType: "projectKey",
            targetId: created.publicKey,
            targetLabel: keyLabel(created),
          }),
        )
      }),
      updateProjectKey: Effect.fn("projects.updateKey")(function* ({
        params: { projectId, publicKey },
        payload,
      }) {
        return yield* auditProjectChildMutation(
          projectId,
          requireFound(
            keys.update(projectId, publicKey, {
              name: Option.fromUndefinedOr(payload.name),
              enabled: Option.fromUndefinedOr(payload.enabled),
            }),
          ),
          (updated) => ({
            action: "projectKey.edit",
            targetType: "projectKey",
            targetId: updated.publicKey,
            targetLabel: keyLabel(updated),
          }),
        )
      }),
      deleteProjectKey: Effect.fn("projects.deleteKey")(function* ({
        params: { projectId, publicKey },
      }) {
        const context = yield* currentAuditContext
        const removed = yield* keys.remove(projectId, publicKey)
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
