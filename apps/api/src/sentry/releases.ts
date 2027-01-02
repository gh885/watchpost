import { InvalidError, NotFoundError } from "@watchpost/failure"
import { Database, nowEpochSeconds, type Db, type TxDb } from "@watchpost/postgres"
import { ReleaseStore } from "@watchpost/releases/db"
import { Effect, Option } from "effect"
import { HttpServerResponse } from "effect/http"
import { HttpApiBuilder } from "effect/http-api"

import { CurrentOrganizationAccess } from "../auth/authorization.ts"
import {
  filterReadableProjects,
  requireProjectRead,
  requireProjectWrite,
} from "../auth/organization.ts"
import { assertScope, requireFound } from "../auth/scopes.ts"
import { RELEASE_NOT_FOUND } from "../releases/handler.ts"
import { sentryApi } from "./api.ts"
import { matchProjectReferences, resolveOrganizationProjects } from "./projects.ts"
import {
  commitInputOf,
  commitJson,
  deployJson,
  nonEmpty,
  optSeconds,
  rejectRefs,
  releaseChanges,
  releaseJson,
} from "./releases-wire.ts"

const inTx = <A, E>(fn: (store: ReleaseStore["Service"]) => Effect.Effect<A, E, TxDb | Db>) =>
  Database.use((db) => db.transaction(ReleaseStore.use(fn)))

const releaseContext = Effect.fnUntraced(function* (version: string, mode: "read" | "write") {
  const access = yield* CurrentOrganizationAccess
  const release = yield* requireFound(
    ReleaseStore.use((store) => store.organizationRelease(access.organizationId, version)),
    RELEASE_NOT_FOUND,
  )
  const projectIds = release.projects.map((project) => project.projectId)
  yield* (mode === "read" ? requireProjectRead : requireProjectWrite)(access, projectIds)
  return { access, version, release }
})

export const sentryReleasesHandlers = HttpApiBuilder.group(
  sentryApi,
  "sentryReleases",
  (handlers) =>
    handlers.handleAll({
      listRepositories: Effect.fn("releases.cli.repositories")(function* () {
        const access = yield* CurrentOrganizationAccess
        yield* assertScope(access.scopes, "project:read")
        return []
      }),
      createOrganizationRelease: Effect.fn("releases.cli.create")(function* ({ payload }) {
        const access = yield* CurrentOrganizationAccess
        const projectIds = yield* resolveOrganizationProjects(
          access.organizationId,
          payload.projects ?? [],
        )
        const existing = yield* ReleaseStore.use((store) =>
          store.organizationRelease(access.organizationId, payload.version),
        )
        const permissionProjects = Option.match(existing, {
          onNone: () => projectIds,
          onSome: (release) => [
            ...new Set([...release.projects.map((project) => project.projectId), ...projectIds]),
          ],
        })
        yield* requireProjectWrite(access, permissionProjects)
        yield* rejectRefs(payload)
        const commits = payload.commits ?? []
        const now = yield* nowEpochSeconds
        const result = yield* inTx(
          Effect.fnUntraced(function* (store) {
            const outcome = yield* store.create({
              organizationId: access.organizationId,
              version: payload.version,
              projectIds,
              ...releaseChanges(payload),
              createdAt: now,
            })
            if (commits.length === 0) return outcome
            yield* store.setCommits(outcome.release.id, commits.map(commitInputOf))
            const release = yield* requireFound(
              store.organizationRelease(access.organizationId, payload.version),
              RELEASE_NOT_FOUND,
            )
            return { created: outcome.created, release }
          }),
        )
        return HttpServerResponse.jsonUnsafe(releaseJson(result.release), {
          status: result.created ? 201 : 200,
        })
      }),
      getOrganizationRelease: Effect.fn("releases.cli.get")(function* ({ params }) {
        const { release } = yield* releaseContext(params.version, "read")
        return releaseJson(release)
      }),
      updateOrganizationRelease: Effect.fn("releases.cli.update")(function* ({ params, payload }) {
        const { access, version } = yield* releaseContext(params.version, "write")
        yield* rejectRefs(payload)
        const commits = payload.commits ?? []
        const clear = payload.refs?.length === 0
        const result = yield* inTx(
          Effect.fnUntraced(function* (store) {
            const updated = yield* requireFound(
              store.update(access.organizationId, version, releaseChanges(payload)),
              RELEASE_NOT_FOUND,
            )
            if (clear || commits.length > 0)
              yield* store.setCommits(updated.id, clear ? [] : commits.map(commitInputOf))
            return yield* requireFound(
              store.organizationRelease(access.organizationId, version),
              RELEASE_NOT_FOUND,
            )
          }),
        )
        return releaseJson(result)
      }),
      deleteOrganizationRelease: Effect.fn("releases.cli.delete")(function* ({ params }) {
        const { access, version } = yield* releaseContext(params.version, "write")
        const result = yield* inTx((store) => store.delete(access.organizationId, version))
        if (result === "missing") return yield* new NotFoundError({ detail: RELEASE_NOT_FOUND })
        if (result === "unsafe")
          return yield* new InvalidError({ reason: "仍有未解决的 Issue 关联该 Release，不能删除" })
        return undefined
      }),
      listOrganizationReleaseCommits: Effect.fn("releases.cli.commits")(function* ({ params }) {
        const { release } = yield* releaseContext(params.version, "read")
        const commits = yield* ReleaseStore.use((store) => store.commitsForRelease(release.id))
        return commits.map(commitJson)
      }),
      getPreviousRelease: Effect.fn("releases.cli.previous")(function* ({ params }) {
        const { access, version } = yield* releaseContext(params.version, "read")
        const previous = yield* ReleaseStore.use((store) =>
          store.previousWithCommits(access.organizationId, version),
        )
        if (Option.isNone(previous)) return {}
        const readable = yield* filterReadableProjects(access, previous.value.projects)
        if (readable.length === 0) return {}
        return releaseJson({ ...previous.value, projects: readable })
      }),
      createReleaseDeploy: Effect.fn("releases.cli.createDeploy")(function* ({ params, payload }) {
        const { access, version, release } = yield* releaseContext(params.version, "write")
        const projectIds =
          payload.projects === undefined || payload.projects === null
            ? release.projects.map((project) => project.projectId)
            : yield* matchProjectReferences(
                release.projects,
                payload.projects,
                () => `部署项目不属于 Release ${version}`,
              )
        const now = yield* nowEpochSeconds
        const deploy = yield* inTx((store) =>
          store.createDeploy({
            organizationId: access.organizationId,
            releaseId: release.id,
            projectIds,
            environment: payload.environment,
            name: nonEmpty(payload.name),
            url: nonEmpty(payload.url),
            dateStarted: optSeconds(payload.dateStarted),
            dateFinished: Option.getOrElse(optSeconds(payload.dateFinished), () => now),
          }),
        )
        return deployJson(deploy)
      }),
      listReleaseDeploys: Effect.fn("releases.cli.deploys")(function* ({ params }) {
        const { release } = yield* releaseContext(params.version, "read")
        const deploys = yield* ReleaseStore.use((store) =>
          store.deploysForRelease(release.id, Option.none()),
        )
        return deploys.map(deployJson)
      }),
    }),
)
