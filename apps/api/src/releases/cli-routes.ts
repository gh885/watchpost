import { InvalidError, NotFoundError } from "@watchpost/failure"
import { Database, type Db, type TxDb } from "@watchpost/postgres"
import { ReleaseStore } from "@watchpost/releases/service"
import { DateTime, Effect, Layer, Option, type Schema } from "effect"
import { HttpRouter, HttpServerResponse } from "effect/http"

import {
  filterReadableProjects,
  requireOrganizationAccess,
  requireProjectRead,
  requireProjectWrite,
} from "../auth/organization.ts"
import { assertScope, requireFound } from "../auth/scopes.ts"
import {
  decodeJsonBody,
  jsonResponse,
  matchProjectReferences,
  orgRoute,
  organizationReference,
  resolveOrganizationProjects,
} from "../http/route.ts"
import {
  CreateReleaseBodySchema,
  DeployBodySchema,
  UpdateReleaseBodySchema,
  commitInputOf,
  commitJson,
  deployJson,
  nonEmpty,
  optSeconds,
  rejectRefs,
  releaseChanges,
  releaseJson,
} from "./cli-wire.ts"
import { RELEASE_NOT_FOUND } from "./handler.ts"

const nowSeconds = Effect.map(DateTime.now, DateTime.toEpochSeconds)
const versionParam = Effect.map(HttpRouter.RouteContext, (route) => route.params.version ?? "")

const decodeBody = <A, RD>(schema: Schema.ConstraintDecoder<A, RD>) =>
  decodeJsonBody(schema, "请求体格式不正确")
const inTx = <A, E>(fn: (store: ReleaseStore["Service"]) => Effect.Effect<A, E, TxDb | Db>) =>
  Database.use((db) => db.transaction(ReleaseStore.use(fn)))

const releaseContext = Effect.fnUntraced(function* (mode: "read" | "write") {
  const version = yield* versionParam
  const access = yield* requireOrganizationAccess(yield* organizationReference)
  const release = yield* requireFound(
    ReleaseStore.use((store) => store.organizationRelease(access.organizationId, version)),
    RELEASE_NOT_FOUND,
  )
  const projectIds = release.projects.map((project) => project.projectId)
  yield* (mode === "read" ? requireProjectRead : requireProjectWrite)(access, projectIds)
  return { access, version, release }
})

const createRelease = Effect.fn("releases.cli.create")(function* () {
  const access = yield* requireOrganizationAccess(yield* organizationReference)
  const body = yield* decodeBody(CreateReleaseBodySchema)
  const projectIds = yield* resolveOrganizationProjects(access.organizationId, body.projects ?? [])
  const existing = yield* ReleaseStore.use((store) =>
    store.organizationRelease(access.organizationId, body.version),
  )
  const permissionProjects = Option.match(existing, {
    onNone: () => projectIds,
    onSome: (release) => [
      ...new Set([...release.projects.map((project) => project.projectId), ...projectIds]),
    ],
  })
  yield* requireProjectWrite(access, permissionProjects)
  yield* rejectRefs(body)
  const commits = body.commits ?? []
  const now = yield* nowSeconds
  const result = yield* inTx(
    Effect.fnUntraced(function* (store) {
      const outcome = yield* store.create({
        organizationId: access.organizationId,
        version: body.version,
        projectIds,
        ...releaseChanges(body),
        createdAt: now,
      })
      if (commits.length > 0)
        yield* store.setCommits(outcome.release.id, commits.map(commitInputOf))
      return outcome
    }),
  )
  return jsonResponse(releaseJson(result.release), result.created ? 201 : 200)
})

const updateRelease = Effect.fn("releases.cli.update")(function* () {
  const { access, version } = yield* releaseContext("write")
  const body = yield* decodeBody(UpdateReleaseBodySchema)
  yield* rejectRefs(body)
  const commits = body.commits ?? []
  const clear = body.refs?.length === 0
  const result = yield* inTx(
    Effect.fnUntraced(function* (store) {
      const updated = yield* requireFound(
        store.update(access.organizationId, version, releaseChanges(body)),
        RELEASE_NOT_FOUND,
      )
      if (commits.length > 0) yield* store.setCommits(updated.id, commits.map(commitInputOf))
      if (clear) yield* store.clearCommits(updated.id)
      return yield* requireFound(
        store.organizationRelease(access.organizationId, version),
        RELEASE_NOT_FOUND,
      )
    }),
  )
  return jsonResponse(releaseJson(result))
})

const deleteRelease = Effect.fn("releases.cli.delete")(function* () {
  const { access, version } = yield* releaseContext("write")
  const result = yield* inTx((store) => store.delete(access.organizationId, version))
  if (result === "missing") return yield* new NotFoundError({ detail: RELEASE_NOT_FOUND })
  if (result === "unsafe")
    return yield* new InvalidError({ reason: "仍有未解决的 Issue 关联该 Release，不能删除" })
  return HttpServerResponse.empty()
})

const createDeploy = Effect.fn("releases.cli.createDeploy")(function* () {
  const { access, version, release } = yield* releaseContext("write")
  const body = yield* decodeBody(DeployBodySchema)
  const projectIds =
    body.projects === undefined || body.projects === null
      ? release.projects.map((project) => project.projectId)
      : yield* matchProjectReferences(
          release.projects,
          body.projects,
          () => `部署项目不属于 Release ${version}`,
        )
  const now = yield* nowSeconds
  const deploy = yield* inTx((store) =>
    store.createDeploy({
      organizationId: access.organizationId,
      releaseId: release.id,
      projectIds,
      environment: body.environment,
      name: nonEmpty(body.name),
      url: nonEmpty(body.url),
      dateStarted: optSeconds(body.dateStarted),
      dateFinished: Option.getOrElse(optSeconds(body.dateFinished), () => now),
    }),
  )
  return jsonResponse(deployJson(deploy), 201)
})

const readRelease = <A, E, R>(
  span: string,
  load: (
    ctx: Effect.Success<ReturnType<typeof releaseContext>>,
    store: ReleaseStore["Service"],
  ) => Effect.Effect<A, E, R>,
) =>
  Effect.gen(function* () {
    const ctx = yield* releaseContext("read")
    return jsonResponse(yield* ReleaseStore.use((store) => load(ctx, store)))
  }).pipe(Effect.withSpan(span))

export const releaseCliRoutes = Layer.mergeAll(
  orgRoute(
    "GET",
    "/repos/",
    Effect.gen(function* () {
      const access = yield* requireOrganizationAccess(yield* organizationReference)
      yield* assertScope(access.scopes, "project:read")
      return jsonResponse([])
    }).pipe(Effect.withSpan("releases.cli.repositories")),
  ),
  orgRoute("POST", "/releases/", createRelease()),
  orgRoute(
    "GET",
    "/releases/:version/",
    readRelease("releases.cli.get", ({ release }) => Effect.succeed(releaseJson(release))),
  ),
  orgRoute("PUT", "/releases/:version/", updateRelease()),
  orgRoute("DELETE", "/releases/:version/", deleteRelease()),
  orgRoute(
    "GET",
    "/releases/:version/commits/",
    readRelease("releases.cli.commits", ({ release }, store) =>
      Effect.map(store.commitsForRelease(release.id), (commits) => commits.map(commitJson)),
    ),
  ),
  orgRoute(
    "GET",
    "/releases/:version/previous-with-commits/",
    readRelease("releases.cli.previous", ({ access, version }, store) =>
      Effect.gen(function* () {
        const previous = yield* store.previousWithCommits(access.organizationId, version)
        if (Option.isNone(previous)) return {}
        const readable = yield* filterReadableProjects(access, previous.value.projects)
        if (readable.length === 0) return {}
        return releaseJson({ ...previous.value, projects: readable })
      }),
    ),
  ),
  orgRoute("POST", "/releases/:version/deploys/", createDeploy()),
  orgRoute(
    "GET",
    "/releases/:version/deploys/",
    readRelease("releases.cli.deploys", ({ release }, store) =>
      Effect.map(store.deploysForRelease(release.id, Option.none()), (deploys) =>
        deploys.map(deployJson),
      ),
    ),
  ),
)
