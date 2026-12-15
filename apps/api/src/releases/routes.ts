import { InvalidError, NotFoundError } from "@watchpost/failure"
import { Database } from "@watchpost/postgres"
import type { OrganizationId, ProjectId } from "@watchpost/projects"
import { ProjectStore } from "@watchpost/projects/service"
import {
  CommitFileChangeTypeSchema,
  ReleaseStatusSchema,
  ReleaseVersionSchema,
  type ReleaseCommitInput,
} from "@watchpost/releases"
import { ReleaseStore, type OrganizationRelease } from "@watchpost/releases/service"
import { Clock, Effect, Layer, Option, Schema } from "effect"
import {
  HttpRouter,
  HttpServerRequest,
  HttpServerResponse,
  HttpServerRespondable,
} from "effect/http"

import {
  requireOrganizationAccess,
  requireProjectRead,
  requireProjectWrite,
} from "../auth/organization.ts"

const ORGANIZATION_REF = "organizationReference"
const VERSION = "version"

const invalid = (reason: string) => new InvalidError({ reason })

const present = <A>(value: A | null | undefined): Option.Option<A> =>
  Option.fromUndefinedOr(value ?? undefined)

const nonEmptyText = (value: Option.Option<string>): Option.Option<string> =>
  Option.match(value, {
    onNone: () => Option.none(),
    onSome: (text) => (text === "" ? Option.none() : Option.some(text)),
  })

const seconds = (value: Date): number => value.getTime() / 1000

const iso = (value: number): string => new Date(value * 1000).toISOString()

const nowSeconds = Effect.map(Clock.currentTimeMillis, (millis) => Math.floor(millis / 1000))

const PatchSchema = Schema.Struct({
  path: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(510)),
  type: CommitFileChangeTypeSchema,
})

const CommitPayloadSchema = Schema.Struct({
  id: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(64)),
  repository: Schema.optionalKey(Schema.NullOr(Schema.String.check(Schema.isMaxLength(200)))),
  message: Schema.optionalKey(Schema.NullOr(Schema.String)),
  author_name: Schema.optionalKey(Schema.NullOr(Schema.String.check(Schema.isMaxLength(128)))),
  author_email: Schema.optionalKey(Schema.NullOr(Schema.String.check(Schema.isMaxLength(200)))),
  timestamp: Schema.optionalKey(Schema.NullOr(Schema.DateFromString)),
  patch_set: Schema.optionalKey(Schema.NullOr(Schema.Array(PatchSchema))),
})

const RefPayloadSchema = Schema.Struct({
  repository: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(200)),
  commit: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(64)),
  previousCommit: Schema.optionalKey(Schema.NullOr(Schema.String)),
})

const HeadCommitPayloadSchema = Schema.Struct({
  currentId: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(64)),
  repository: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(200)),
  previousId: Schema.optionalKey(Schema.NullOr(Schema.String)),
})

const ReleaseFields = {
  url: Schema.optionalKey(Schema.NullOr(Schema.String.check(Schema.isMaxLength(200)))),
  dateReleased: Schema.optionalKey(Schema.NullOr(Schema.DateFromString)),
  status: Schema.optionalKey(Schema.NullOr(ReleaseStatusSchema)),
  commits: Schema.optionalKey(Schema.NullOr(Schema.Array(CommitPayloadSchema))),
  refs: Schema.optionalKey(Schema.NullOr(Schema.Array(RefPayloadSchema))),
  headCommits: Schema.optionalKey(Schema.NullOr(Schema.Array(HeadCommitPayloadSchema))),
}

const CreateReleaseBodySchema = Schema.Struct({
  version: ReleaseVersionSchema,
  projects: Schema.optionalKey(Schema.NullOr(Schema.Array(Schema.String))),
  ...ReleaseFields,
})

const UpdateReleaseBodySchema = Schema.Struct({
  projects: Schema.optionalKey(Schema.NullOr(Schema.Array(Schema.String))),
  ...ReleaseFields,
})

const EnvironmentSchema = Schema.String.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(64),
  Schema.isPattern(/^[^\n\r\f/]*$/u),
)

const DeployBodySchema = Schema.Struct({
  environment: EnvironmentSchema,
  name: Schema.optionalKey(Schema.NullOr(Schema.String.check(Schema.isMaxLength(64)))),
  url: Schema.optionalKey(Schema.NullOr(Schema.String.check(Schema.isMaxLength(200)))),
  dateStarted: Schema.optionalKey(Schema.NullOr(Schema.DateFromString)),
  dateFinished: Schema.optionalKey(Schema.NullOr(Schema.DateFromString)),
  projects: Schema.optionalKey(Schema.NullOr(Schema.Array(Schema.String))),
})

const decodeBody = <S extends Schema.Top>(schema: S) =>
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest
    const text = yield* request.text
    return yield* Schema.decodeEffect(Schema.fromJsonString(schema))(text).pipe(
      Effect.mapError(() => invalid("请求体格式不正确")),
    )
  })

const organizationReference = Effect.map(
  HttpRouter.RouteContext,
  (route) => route.params[ORGANIZATION_REF] ?? "",
)

const versionOf = Effect.map(HttpRouter.RouteContext, (route) => route.params[VERSION] ?? "")

const toResponse = <E, R>(effect: Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>) =>
  effect.pipe(
    Effect.catch((error) =>
      HttpServerRespondable.isRespondable(error)
        ? HttpServerRespondable.toResponse(error)
        : Effect.die(error),
    ),
  )

const commitInputOf = (commit: typeof CommitPayloadSchema.Type): ReleaseCommitInput => ({
  id: commit.id,
  repository: present(commit.repository).pipe(Option.getOrElse(() => "")),
  message: present(commit.message),
  authorName: present(commit.author_name),
  authorEmail: present(commit.author_email),
  committedAt: Option.map(present(commit.timestamp), seconds),
  patchSet: present(commit.patch_set)
    .pipe(Option.getOrElse(() => []))
    .map((file) => ({
      path: file.path,
      type: file.type,
    })),
})

const commitJson = (commit: {
  readonly id: string
  readonly repository: string
  readonly message: Option.Option<string>
  readonly author_name: Option.Option<string>
  readonly author_email: Option.Option<string>
  readonly committed_at: Option.Option<number>
}) => ({
  id: commit.id,
  message: Option.getOrNull(commit.message),
  dateCreated: Option.match(commit.committed_at, {
    onNone: () => null,
    onSome: iso,
  }),
  pullRequest: null,
  suspectCommitType: "",
  repository: {
    id: commit.repository,
    name: commit.repository,
    url: null,
    provider: { id: "git", name: "git" },
  },
  author: {
    name: Option.getOrNull(commit.author_name),
    email: Option.getOrNull(commit.author_email),
  },
})

const releaseJson = (release: OrganizationRelease) => ({
  id: release.id,
  version: release.version,
  shortVersion: release.version,
  dateCreated: iso(release.createdAt),
  dateReleased: Option.match(release.releasedAt, {
    onNone: () => null,
    onSome: iso,
  }),
  firstEvent: null,
  lastEvent: Option.match(release.lastEvent, {
    onNone: () => null,
    onSome: iso,
  }),
  lastCommit: Option.match(release.lastCommit, {
    onNone: () => null,
    onSome: (commit) => commitJson(commit),
  }),
  newGroups: release.projects.reduce((total, project) => total + project.newGroups, 0),
  projects: release.projects.map((project) => ({
    id: project.projectId,
    slug: project.slug,
    name: project.slug,
    platform: null,
  })),
  commitCount: release.commitCount,
  deployCount: release.deployCount,
  status: release.status,
  url: Option.getOrNull(release.url),
  ref: null,
  versionInfo: {},
})

const deployJson = (deploy: {
  readonly id: string
  readonly environment: string
  readonly name: Option.Option<string>
  readonly url: Option.Option<string>
  readonly date_started: Option.Option<number>
  readonly date_finished: number
}) => ({
  id: deploy.id,
  environment: deploy.environment,
  name: Option.getOrNull(deploy.name),
  url: Option.getOrNull(deploy.url),
  dateStarted: Option.match(deploy.date_started, { onNone: () => null, onSome: iso }),
  dateFinished: iso(deploy.date_finished),
})

const resolveProjects = Effect.fnUntraced(function* (
  organizationId: OrganizationId,
  requested: readonly string[],
) {
  const projects = yield* ProjectStore
  const available = yield* projects.list(organizationId)
  const resolved: ProjectId[] = []
  for (const reference of requested) {
    const found = available.find(
      (project) => project.projectId === reference || project.slug === reference,
    )
    if (found === undefined) return yield* invalid(`项目不存在: ${reference}`)
    if (!resolved.includes(found.projectId)) resolved.push(found.projectId)
  }
  return resolved
})

const releaseOf = Effect.fnUntraced(function* (organizationId: OrganizationId, version: string) {
  const store = yield* ReleaseStore
  const release = yield* store.organizationRelease(organizationId, version)
  if (Option.isNone(release)) return yield* new NotFoundError({ detail: "Release 不存在" })
  return release.value
})

const unsupportedRefs = (body: {
  readonly refs?: readonly unknown[] | null | undefined
  readonly headCommits?: readonly unknown[] | null | undefined
}): Effect.Effect<void, InvalidError> => {
  const refs = present(body.refs).pipe(Option.getOrElse(() => []))
  const heads = present(body.headCommits).pipe(Option.getOrElse(() => []))
  return refs.length > 0 || heads.length > 0
    ? Effect.fail(invalid("未接入代码仓库，无法按 ref 拉取提交；请使用 local 或 auto 在本地提交"))
    : Effect.void
}

const createOrganizationRelease = Effect.fn("releases.cli.create")(function* () {
  const reference = yield* organizationReference
  const access = yield* requireOrganizationAccess(reference)
  const body = yield* decodeBody(CreateReleaseBodySchema)
  const requested = present(body.projects).pipe(Option.getOrElse(() => []))
  const projectIds = yield* resolveProjects(access.organizationId, requested)
  const store = yield* ReleaseStore
  const existing = yield* store.organizationRelease(access.organizationId, body.version)
  const permissionProjects = Option.match(existing, {
    onNone: () => projectIds,
    onSome: (release) => [
      ...new Set([...release.projects.map((project) => project.projectId), ...projectIds]),
    ],
  })
  yield* requireProjectWrite(access, permissionProjects)
  yield* unsupportedRefs(body)
  const commits = present(body.commits).pipe(Option.getOrElse(() => []))
  const created = yield* nowSeconds.pipe(
    Effect.map((now) => ({
      organizationId: access.organizationId,
      version: body.version,
      projectIds,
      url: nonEmptyText(present(body.url)),
      releasedAt: Option.map(present(body.dateReleased), seconds),
      status: present(body.status),
      createdAt: now,
    })),
  )
  const database = yield* Database
  const result = yield* database.transaction(
    Effect.gen(function* () {
      const releaseStore = yield* ReleaseStore
      const outcome = yield* releaseStore.create(created)
      if (commits.length > 0) {
        yield* releaseStore.setCommits(outcome.release.id, commits.map(commitInputOf))
      }
      return outcome
    }),
  )
  const status = result.created ? 201 : 200
  return HttpServerResponse.setStatus(
    HttpServerResponse.jsonUnsafe(releaseJson(result.release)),
    status,
  )
})

const updateOrganizationRelease = Effect.fn("releases.cli.update")(function* () {
  const reference = yield* organizationReference
  const version = yield* versionOf
  const access = yield* requireOrganizationAccess(reference)
  const body = yield* decodeBody(UpdateReleaseBodySchema)
  const target = yield* releaseOf(access.organizationId, version)
  yield* requireProjectWrite(
    access,
    target.projects.map((project) => project.projectId),
  )
  yield* unsupportedRefs(body)
  const changes = {
    url: nonEmptyText(present(body.url)),
    releasedAt: Option.map(present(body.dateReleased), seconds),
    status: present(body.status),
  }
  const commits = present(body.commits).pipe(Option.getOrElse(() => []))
  const clear = present(body.refs).pipe(
    Option.match({ onNone: () => false, onSome: (refs) => refs.length === 0 }),
  )
  const database = yield* Database
  const result = yield* database.transaction(
    Effect.gen(function* () {
      const releaseStore = yield* ReleaseStore
      const updated = yield* releaseStore.update(access.organizationId, version, changes)
      if (Option.isNone(updated)) return yield* new NotFoundError({ detail: "Release 不存在" })
      if (commits.length > 0) {
        yield* releaseStore.setCommits(updated.value.id, commits.map(commitInputOf))
      }
      if (clear) yield* releaseStore.clearCommits(updated.value.id)
      return yield* releaseStore.organizationRelease(access.organizationId, version)
    }),
  )
  if (Option.isNone(result)) return yield* new NotFoundError({ detail: "Release 不存在" })
  return HttpServerResponse.jsonUnsafe(releaseJson(result.value))
})

const getOrganizationRelease = Effect.fn("releases.cli.get")(function* () {
  const reference = yield* organizationReference
  const version = yield* versionOf
  const access = yield* requireOrganizationAccess(reference)
  const release = yield* releaseOf(access.organizationId, version)
  yield* requireProjectRead(
    access,
    release.projects.map((project) => project.projectId),
  )
  return HttpServerResponse.jsonUnsafe(releaseJson(release))
})

const deleteOrganizationRelease = Effect.fn("releases.cli.delete")(function* () {
  const reference = yield* organizationReference
  const version = yield* versionOf
  const access = yield* requireOrganizationAccess(reference)
  const target = yield* releaseOf(access.organizationId, version)
  yield* requireProjectWrite(
    access,
    target.projects.map((project) => project.projectId),
  )
  const database = yield* Database
  const result = yield* database.transaction(
    Effect.gen(function* () {
      const store = yield* ReleaseStore
      return yield* store.delete(access.organizationId, version)
    }),
  )
  if (result === "missing") return yield* new NotFoundError({ detail: "Release 不存在" })
  if (result === "unsafe") {
    return yield* invalid("仍有未解决的 Issue 关联该 Release，不能删除")
  }
  return HttpServerResponse.setStatus(HttpServerResponse.empty(), 204)
})

const listOrganizationReleaseCommits = Effect.fn("releases.cli.commits")(function* () {
  const reference = yield* organizationReference
  const version = yield* versionOf
  const access = yield* requireOrganizationAccess(reference)
  const release = yield* releaseOf(access.organizationId, version)
  yield* requireProjectRead(
    access,
    release.projects.map((project) => project.projectId),
  )
  const store = yield* ReleaseStore
  const commits = yield* store.commitsForRelease(release.id)
  return HttpServerResponse.jsonUnsafe(commits.map(commitJson))
})

const previousReleaseWithCommits = Effect.fn("releases.cli.previous")(function* () {
  const reference = yield* organizationReference
  const version = yield* versionOf
  const access = yield* requireOrganizationAccess(reference)
  const release = yield* releaseOf(access.organizationId, version)
  yield* requireProjectRead(
    access,
    release.projects.map((project) => project.projectId),
  )
  const store = yield* ReleaseStore
  const previous = yield* store.previousWithCommits(access.organizationId, version)
  if (Option.isNone(previous)) return HttpServerResponse.jsonUnsafe({})
  return HttpServerResponse.jsonUnsafe(releaseJson(previous.value))
})

const createOrganizationDeploy = Effect.fn("releases.cli.createDeploy")(function* () {
  const reference = yield* organizationReference
  const version = yield* versionOf
  const access = yield* requireOrganizationAccess(reference)
  const body = yield* decodeBody(DeployBodySchema)
  const release = yield* releaseOf(access.organizationId, version)
  yield* requireProjectWrite(
    access,
    release.projects.map((project) => project.projectId),
  )
  const requested = present(body.projects)
  const projectIds = Option.match(requested, {
    onNone: () => release.projects.map((project) => project.projectId),
    onSome: (requestedProjects) => {
      const resolved: ProjectId[] = []
      for (const referenceName of requestedProjects) {
        const found = release.projects.find(
          (project) => project.projectId === referenceName || project.slug === referenceName,
        )
        if (found === undefined) return undefined
        resolved.push(found.projectId)
      }
      return resolved
    },
  })
  if (projectIds === undefined) {
    return yield* invalid(`部署项目不属于 Release ${version}`)
  }
  const finished = present(body.dateFinished)
  const started = present(body.dateStarted)
  const now = yield* nowSeconds
  const database = yield* Database
  const deploy = yield* database.transaction(
    Effect.gen(function* () {
      const store = yield* ReleaseStore
      return yield* store.createDeploy({
        organizationId: access.organizationId,
        releaseId: release.id,
        projectIds,
        environment: body.environment,
        name: nonEmptyText(present(body.name)),
        url: nonEmptyText(present(body.url)),
        dateStarted: Option.map(started, seconds),
        dateFinished: Option.match(finished, { onNone: () => now, onSome: seconds }),
      })
    }),
  )
  return HttpServerResponse.setStatus(HttpServerResponse.jsonUnsafe(deployJson(deploy)), 201)
})

const listOrganizationDeploys = Effect.fn("releases.cli.deploys")(function* () {
  const reference = yield* organizationReference
  const version = yield* versionOf
  const access = yield* requireOrganizationAccess(reference)
  const release = yield* releaseOf(access.organizationId, version)
  yield* requireProjectRead(
    access,
    release.projects.map((project) => project.projectId),
  )
  const store = yield* ReleaseStore
  const deploys = yield* store.deploysForRelease(release.id, Option.none())
  return HttpServerResponse.jsonUnsafe(deploys.map(deployJson))
})

const organizationRepositories = Effect.fn("releases.cli.repositories")(function* () {
  const reference = yield* organizationReference
  yield* requireOrganizationAccess(reference)
  return HttpServerResponse.jsonUnsafe([])
})

export const releaseCliRoutes = Layer.mergeAll(
  HttpRouter.add(
    "GET",
    `/api/0/organizations/:${ORGANIZATION_REF}/repos/`,
    toResponse(organizationRepositories()),
  ),
  HttpRouter.add(
    "POST",
    `/api/0/organizations/:${ORGANIZATION_REF}/releases/`,
    toResponse(createOrganizationRelease()),
  ),
  HttpRouter.add(
    "GET",
    `/api/0/organizations/:${ORGANIZATION_REF}/releases/:${VERSION}/`,
    toResponse(getOrganizationRelease()),
  ),
  HttpRouter.add(
    "PUT",
    `/api/0/organizations/:${ORGANIZATION_REF}/releases/:${VERSION}/`,
    toResponse(updateOrganizationRelease()),
  ),
  HttpRouter.add(
    "DELETE",
    `/api/0/organizations/:${ORGANIZATION_REF}/releases/:${VERSION}/`,
    toResponse(deleteOrganizationRelease()),
  ),
  HttpRouter.add(
    "GET",
    `/api/0/organizations/:${ORGANIZATION_REF}/releases/:${VERSION}/commits/`,
    toResponse(listOrganizationReleaseCommits()),
  ),
  HttpRouter.add(
    "GET",
    `/api/0/organizations/:${ORGANIZATION_REF}/releases/:${VERSION}/previous-with-commits/`,
    toResponse(previousReleaseWithCommits()),
  ),
  HttpRouter.add(
    "POST",
    `/api/0/organizations/:${ORGANIZATION_REF}/releases/:${VERSION}/deploys/`,
    toResponse(createOrganizationDeploy()),
  ),
  HttpRouter.add(
    "GET",
    `/api/0/organizations/:${ORGANIZATION_REF}/releases/:${VERSION}/deploys/`,
    toResponse(listOrganizationDeploys()),
  ),
)
