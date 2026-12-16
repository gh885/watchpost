import { CorruptError, UnavailableError } from "@watchpost/failure"
import { groupReleases, issues } from "@watchpost/issues/db/schema"
import {
  Db,
  type Queryable,
  atDatabase,
  atDecode,
  epochOf,
  epochOfNullable,
  slicePage,
  toDate,
  whenSome,
} from "@watchpost/postgres"
import { ProjectIdSchema } from "@watchpost/projects"
import { projects } from "@watchpost/projects/db/schema"
import { and, asc, desc, eq, inArray, lt, max, sql } from "drizzle-orm"
import { Array, Effect, Layer, Option, Schema } from "effect"

import {
  type CommitFileChangeType,
  IssueReleaseSchema,
  ReleaseCommitSchema,
  ReleaseDeploySchema,
  ReleaseFileChangeSchema,
  type ReleaseId,
  ReleaseIdSchema,
  ReleaseSummarySchema,
  ReleaseVersionSchema,
  prepareReleaseCommits,
} from "./index.ts"
import { type DeleteReleaseResult, type OrganizationRelease, ReleaseStore } from "./service.ts"
import {
  commitFileChanges,
  commits,
  deploys,
  releaseCommits,
  releaseProjectEnvironments,
  releaseProjects,
  releases,
} from "./tables.ts"

const decodeReleaseId = Schema.decodeEffect(ReleaseIdSchema)
const decodeReleaseIdResult = Schema.decodeUnknownResult(ReleaseIdSchema)
const decodeSummary = Schema.decodeEffect(ReleaseSummarySchema)
const decodeSummaries = Schema.decodeEffect(Schema.Array(ReleaseSummarySchema))
const decodeIssueReleases = Schema.decodeEffect(Schema.Array(IssueReleaseSchema))
const decodeCommits = Schema.decodeEffect(Schema.Array(ReleaseCommitSchema))
const decodeFileChanges = Schema.decodeEffect(Schema.Array(ReleaseFileChangeSchema))
const decodeDeploy = Schema.decodeEffect(ReleaseDeploySchema)
const decodeDeploys = Schema.decodeEffect(Schema.Array(ReleaseDeploySchema))
const decodeProjectSummaries = Schema.decodeEffect(
  Schema.Array(
    Schema.Struct({
      projectId: ProjectIdSchema,
      slug: Schema.String,
      newGroups: Schema.Int,
      firstSeen: Schema.Finite,
      lastSeen: Schema.Finite,
    }),
  ),
)

const toNullableDate = (value: Option.Option<number>): Date | null =>
  Option.getOrNull(Option.map(value, toDate))

const commitCountOf = sql<number>`(select count(*)::int from release_commits where release_commits.release_id = ${releases.id})`
const deployCountOf = sql<number>`(select count(*)::int from deploys where deploys.release_id = ${releases.id})`

const summaryColumns = {
  version: releases.version,
  created_at: epochOf(releases.createdAt),
  released_at: epochOfNullable(releases.releasedAt),
  url: releases.url,
  status: releases.status,
  first_seen: epochOf(releaseProjects.firstSeen),
  last_seen: epochOf(releaseProjects.lastSeen),
  new_groups: releaseProjects.newGroups,
  commit_count: commitCountOf.mapWith(Number),
  deploy_count: deployCountOf.mapWith(Number),
}

const deployColumns = {
  id: deploys.id,
  environment: deploys.environment,
  name: deploys.name,
  url: deploys.url,
  date_started: epochOfNullable(deploys.dateStarted),
  date_finished: epochOf(deploys.dateFinished),
}

const commitColumns = {
  id: commits.key,
  repository: commits.repository,
  message: commits.message,
  author_name: commits.authorName,
  author_email: commits.authorEmail,
  committed_at: epochOfNullable(commits.committedAt),
}

const orgReleaseWhere = (organizationId: string, version: string) =>
  and(eq(releases.organizationId, organizationId), eq(releases.version, version))

const projectReleaseWhere = (projectId: string, version: string) =>
  and(eq(releaseProjects.projectId, projectId), eq(releases.version, version))

const findOrgReleaseId = (db: Queryable, organizationId: string, version: string) =>
  Effect.gen(function* () {
    const [row] = yield* db
      .select({ id: releases.id })
      .from(releases)
      .where(orgReleaseWhere(organizationId, version))
      .limit(1)
      .pipe(atDatabase)
    return row === undefined
      ? Option.none()
      : Option.some(yield* decodeReleaseId(row.id).pipe(atDecode))
  })

const projectReleaseSummary = (db: Queryable, projectId: string, version: string) =>
  Effect.gen(function* () {
    const [row] = yield* db
      .select(summaryColumns)
      .from(releaseProjects)
      .innerJoin(releases, eq(releases.id, releaseProjects.releaseId))
      .where(projectReleaseWhere(projectId, version))
      .limit(1)
      .pipe(atDatabase)
    return row === undefined ? Option.none() : Option.some(yield* decodeSummary(row).pipe(atDecode))
  })

const queryReleaseCommits = (db: Queryable, releaseId: string, limit?: number) =>
  Effect.gen(function* () {
    const query = db
      .select(commitColumns)
      .from(releaseCommits)
      .innerJoin(commits, eq(commits.id, releaseCommits.commitId))
      .where(eq(releaseCommits.releaseId, releaseId))
      .orderBy(asc(releaseCommits.order))
    const rows = yield* (limit === undefined ? query : query.limit(limit)).pipe(atDatabase)
    return yield* decodeCommits(rows).pipe(atDecode)
  })

const organizationReleaseOf = (db: Queryable, organizationId: string, version: string) =>
  Effect.gen(function* () {
    const [row] = yield* db
      .select({
        id: releases.id,
        version: releases.version,
        createdAt: epochOf(releases.createdAt),
        releasedAt: epochOfNullable(releases.releasedAt),
        url: releases.url,
        status: releases.status,
        commitCount: commitCountOf.mapWith(Number),
        deployCount: deployCountOf.mapWith(Number),
      })
      .from(releases)
      .where(orgReleaseWhere(organizationId, version))
      .limit(1)
      .pipe(atDatabase)
    if (row === undefined) return Option.none()
    const id = yield* decodeReleaseId(row.id).pipe(atDecode)
    const projectRows = yield* db
      .select({
        projectId: releaseProjects.projectId,
        slug: projects.slug,
        newGroups: releaseProjects.newGroups,
        firstSeen: epochOf(releaseProjects.firstSeen),
        lastSeen: epochOf(releaseProjects.lastSeen),
      })
      .from(releaseProjects)
      .innerJoin(projects, eq(projects.id, releaseProjects.projectId))
      .where(eq(releaseProjects.releaseId, id))
      .orderBy(asc(projects.slug))
      .pipe(atDatabase)
    const projectSummaries = yield* decodeProjectSummaries(projectRows).pipe(atDecode)
    const [lastCommit] = yield* queryReleaseCommits(db, id, 1)
    return Option.some({
      id,
      version: row.version,
      createdAt: row.createdAt,
      releasedAt: Option.fromNullOr(row.releasedAt),
      url: Option.fromNullOr(row.url),
      status: row.status,
      projects: projectSummaries,
      lastEvent:
        projectSummaries.length === 0
          ? Option.none()
          : Option.some(Math.max(...projectSummaries.map((p) => p.lastSeen))),
      commitCount: row.commitCount,
      deployCount: row.deployCount,
      lastCommit: Option.fromUndefinedOr(lastCommit),
    } satisfies OrganizationRelease)
  })

export const releaseStoreLayer = Layer.succeed(
  ReleaseStore,
  ReleaseStore.of({
    ensure: Effect.fn("ReleaseStore.ensure")(function* (input) {
      const version = Schema.decodeOption(ReleaseVersionSchema)(input.version)
      if (Option.isNone(version)) {
        yield* Effect.logWarning("跳过非法 release 版本", { version: input.version })
        return Option.none()
      }
      const db = yield* Db
      const [project] = yield* db
        .select({ organizationId: projects.organizationId })
        .from(projects)
        .where(eq(projects.id, input.projectId))
        .pipe(atDatabase)
      if (project === undefined) return yield* new CorruptError({ reason: "项目不存在" })

      const at = toDate(input.timestamp)
      const [upserted] = yield* db
        .insert(releases)
        .values({ organizationId: project.organizationId, version: version.value, createdAt: at })
        .onConflictDoUpdate({
          target: [releases.organizationId, releases.version],
          set: { version: sql`${releases.version}` },
        })
        .returning({ id: releases.id, createdAt: epochOf(releases.createdAt) })
        .pipe(atDatabase)
      if (upserted === undefined) {
        return yield* new UnavailableError({ reason: "Release 写入没有找到行" })
      }
      const id = yield* decodeReleaseId(upserted.id).pipe(atDecode)
      const environment = Option.getOrElse(input.environment, () => "")

      yield* db
        .insert(releaseProjects)
        .values({ releaseId: id, projectId: input.projectId, firstSeen: at, lastSeen: at })
        .onConflictDoUpdate({
          target: [releaseProjects.releaseId, releaseProjects.projectId],
          set: {
            firstSeen: sql`least(${releaseProjects.firstSeen}, ${at})`,
            lastSeen: sql`greatest(${releaseProjects.lastSeen}, ${at})`,
          },
        })
        .pipe(atDatabase)

      yield* db
        .insert(releaseProjectEnvironments)
        .values({
          releaseId: id,
          projectId: input.projectId,
          environment,
          firstSeen: at,
          lastSeen: at,
        })
        .onConflictDoUpdate({
          target: [
            releaseProjectEnvironments.releaseId,
            releaseProjectEnvironments.projectId,
            releaseProjectEnvironments.environment,
          ],
          set: {
            firstSeen: sql`least(${releaseProjectEnvironments.firstSeen}, ${at})`,
            lastSeen: sql`greatest(${releaseProjectEnvironments.lastSeen}, ${at})`,
          },
        })
        .pipe(atDatabase)

      return Option.some({ id, createdAt: upserted.createdAt })
    }),

    markNewIssue: Effect.fn("ReleaseStore.markNewIssue")(function* (input) {
      const db = yield* Db
      const environment = Option.getOrElse(input.environment, () => "")
      yield* db
        .update(releaseProjects)
        .set({ newGroups: sql`${releaseProjects.newGroups} + 1` })
        .where(
          and(
            eq(releaseProjects.releaseId, input.releaseId),
            eq(releaseProjects.projectId, input.projectId),
          ),
        )
        .pipe(atDatabase)
      yield* db
        .update(releaseProjectEnvironments)
        .set({ newIssuesCount: sql`${releaseProjectEnvironments.newIssuesCount} + 1` })
        .where(
          and(
            eq(releaseProjectEnvironments.releaseId, input.releaseId),
            eq(releaseProjectEnvironments.projectId, input.projectId),
            eq(releaseProjectEnvironments.environment, environment),
          ),
        )
        .pipe(atDatabase)
    }),

    list: Effect.fn("ReleaseStore.list")(function* (request) {
      const rows = yield* (yield* Db)
        .select({
          ...summaryColumns,
          id: releases.id,
          rawReleasedAt: releases.releasedAt,
          rawCreatedAt: releases.createdAt,
        })
        .from(releaseProjects)
        .innerJoin(releases, eq(releases.id, releaseProjects.releaseId))
        .where(
          and(
            eq(releaseProjects.projectId, request.projectId),
            whenSome(request.query, (query) => sql`${releases.version} ilike ${`%${query}%`}`),
            whenSome(
              request.cursor,
              (value) =>
                sql`(coalesce(${releases.releasedAt}, ${releases.createdAt}), ${releases.id}) < (${new Date(value.timestamp)}, ${value.id}::uuid)`,
            ),
          ),
        )
        .orderBy(
          sql`coalesce(${releases.releasedAt}, ${releases.createdAt}) desc`,
          desc(releases.id),
        )
        .limit(request.limit + 1)
        .pipe(atDatabase)
      const page = slicePage(rows, request.limit, (row) => ({
        timestamp: (row.rawReleasedAt ?? row.rawCreatedAt).getTime(),
        id: row.id,
      }))
      return {
        releases: yield* decodeSummaries(page.items).pipe(atDecode),
        nextCursor: page.nextCursor,
      }
    }),

    find: Effect.fn("ReleaseStore.find")(function* (projectId, version) {
      const [row] = yield* (yield* Db)
        .select({ id: releases.id })
        .from(releaseProjects)
        .innerJoin(releases, eq(releases.id, releaseProjects.releaseId))
        .where(projectReleaseWhere(projectId, version))
        .limit(1)
        .pipe(atDatabase)
      return row === undefined
        ? Option.none()
        : Option.some(yield* decodeReleaseId(row.id).pipe(atDecode))
    }),

    detail: Effect.fn("ReleaseStore.detail")(function* (projectId, version) {
      return yield* projectReleaseSummary(yield* Db, projectId, version)
    }),

    setStatus: Effect.fn("ReleaseStore.setStatus")(function* (projectId, version, status) {
      const db = yield* Db
      const [row] = yield* db
        .select({ id: releases.id })
        .from(releaseProjects)
        .innerJoin(releases, eq(releases.id, releaseProjects.releaseId))
        .where(projectReleaseWhere(projectId, version))
        .limit(1)
        .pipe(atDatabase)
      if (row === undefined) return Option.none()
      yield* db.update(releases).set({ status }).where(eq(releases.id, row.id)).pipe(atDatabase)
      return yield* projectReleaseSummary(db, projectId, version)
    }),

    issueReleases: Effect.fn("ReleaseStore.issueReleases")(function* (projectId, issueId) {
      const rows = yield* (yield* Db)
        .select({
          version: releases.version,
          environment: groupReleases.environment,
          first_seen: epochOf(groupReleases.firstSeen),
          last_seen: epochOf(groupReleases.lastSeen),
        })
        .from(groupReleases)
        .innerJoin(releases, eq(releases.id, groupReleases.releaseId))
        .innerJoin(
          releaseProjects,
          and(eq(releaseProjects.projectId, projectId), eq(releaseProjects.releaseId, releases.id)),
        )
        .where(eq(groupReleases.issueId, issueId))
        .orderBy(desc(groupReleases.lastSeen))
        .limit(50)
        .pipe(atDatabase)
      return yield* decodeIssueReleases(rows).pipe(atDecode)
    }),

    prune: Effect.fn("ReleaseStore.prune")(function* (before, limit) {
      const db = yield* Db
      const rows = yield* db
        .select({ id: releases.id })
        .from(releases)
        .innerJoin(releaseProjects, eq(releaseProjects.releaseId, releases.id))
        .groupBy(releases.id)
        .having(lt(max(releaseProjects.lastSeen), before))
        .limit(limit)
        .pipe(atDatabase)
      if (rows.length === 0) return []
      const ids = rows.map((row) => row.id)
      yield* db.delete(releases).where(inArray(releases.id, ids)).pipe(atDatabase)
      return Array.filterMap(ids, (id) => decodeReleaseIdResult(id))
    }),

    organizationRelease: Effect.fn("ReleaseStore.organizationRelease")(
      function* (organizationId, version) {
        return yield* organizationReleaseOf(yield* Db, organizationId, version)
      },
    ),

    create: Effect.fn("ReleaseStore.create")(function* (input) {
      const db = yield* Db
      const at = toDate(input.createdAt)
      const [inserted] = yield* db
        .insert(releases)
        .values({
          organizationId: input.organizationId,
          version: input.version,
          createdAt: at,
          url: Option.getOrNull(input.url),
          releasedAt: toNullableDate(input.releasedAt),
          status: Option.getOrElse(input.status, () => "open"),
        })
        .onConflictDoNothing()
        .returning({ id: releases.id })
        .pipe(atDatabase)
      const created = inserted !== undefined
      if (!created && Option.isSome(input.status)) {
        yield* db
          .update(releases)
          .set({ status: input.status.value })
          .where(orgReleaseWhere(input.organizationId, input.version))
          .pipe(atDatabase)
      }
      const releaseId =
        inserted !== undefined
          ? yield* decodeReleaseId(inserted.id).pipe(atDecode)
          : Option.getOrUndefined(yield* findOrgReleaseId(db, input.organizationId, input.version))
      if (releaseId === undefined)
        return yield* new CorruptError({ reason: "Release 创建后不存在" })
      if (input.projectIds.length > 0) {
        yield* db
          .insert(releaseProjects)
          .values(
            input.projectIds.map((projectId) => ({
              releaseId,
              projectId,
              firstSeen: at,
              lastSeen: at,
            })),
          )
          .onConflictDoNothing()
          .pipe(atDatabase)
      }
      const release = yield* organizationReleaseOf(db, input.organizationId, input.version)
      if (Option.isNone(release)) return yield* new CorruptError({ reason: "Release 读取为空" })
      return { created, release: release.value }
    }),

    update: Effect.fn("ReleaseStore.update")(function* (organizationId, version, changes) {
      const db = yield* Db
      const id = yield* findOrgReleaseId(db, organizationId, version)
      if (Option.isNone(id)) return Option.none()
      const set: Partial<{
        url: string | null
        releasedAt: Date | null
        status: OrganizationRelease["status"]
      }> = {}
      if (Option.isSome(changes.url)) set.url = changes.url.value
      if (Option.isSome(changes.releasedAt)) set.releasedAt = toDate(changes.releasedAt.value)
      if (Option.isSome(changes.status)) set.status = changes.status.value
      if (Object.keys(set).length > 0) {
        yield* db.update(releases).set(set).where(eq(releases.id, id.value)).pipe(atDatabase)
      }
      return yield* organizationReleaseOf(db, organizationId, version)
    }),

    delete: Effect.fn("ReleaseStore.delete")(function* (organizationId, version): Effect.fn.Return<
      DeleteReleaseResult,
      CorruptError | UnavailableError,
      Db
    > {
      const db = yield* Db
      const id = yield* findOrgReleaseId(db, organizationId, version)
      if (Option.isNone(id)) return "missing"
      const active = yield* db
        .select({ issueId: groupReleases.issueId })
        .from(groupReleases)
        .innerJoin(issues, eq(issues.id, groupReleases.issueId))
        .where(and(eq(groupReleases.releaseId, id.value), eq(issues.status, "unresolved")))
        .limit(1)
        .pipe(atDatabase)
      if (active.length > 0) return "unsafe"
      yield* db.delete(groupReleases).where(eq(groupReleases.releaseId, id.value)).pipe(atDatabase)
      yield* db.delete(releases).where(eq(releases.id, id.value)).pipe(atDatabase)
      return "deleted"
    }),

    previousWithCommits: Effect.fn("ReleaseStore.previousWithCommits")(
      function* (organizationId, version) {
        const db = yield* Db
        const target = yield* organizationReleaseOf(db, organizationId, version)
        if (Option.isNone(target)) return Option.none()
        const projectIds = target.value.projects.map((project) => project.projectId)
        if (projectIds.length === 0) return Option.none()
        const startDate = toDate(
          Option.getOrElse(target.value.releasedAt, () => target.value.createdAt),
        )
        const [row] = yield* db
          .select({ version: releases.version })
          .from(releases)
          .where(
            and(
              eq(releases.organizationId, organizationId),
              sql`coalesce(${releases.releasedAt}, ${releases.createdAt}) <= ${startDate}`,
              sql`exists (select 1 from release_commits where release_commits.release_id = ${releases.id})`,
              sql`exists (select 1 from release_projects where release_projects.release_id = ${releases.id} and release_projects.project_id in (${sql.join(
                projectIds.map((projectId) => sql`${projectId}`),
                sql`, `,
              )}))`,
            ),
          )
          .orderBy(
            sql`coalesce(${releases.releasedAt}, ${releases.createdAt}) desc`,
            desc(releases.id),
          )
          .limit(1)
          .pipe(atDatabase)
        return row === undefined
          ? Option.none()
          : yield* organizationReleaseOf(db, organizationId, row.version)
      },
    ),

    setCommits: Effect.fn("ReleaseStore.setCommits")(function* (releaseId, inputs) {
      const db = yield* Db
      const prepared = prepareReleaseCommits(inputs)
      yield* db
        .delete(releaseCommits)
        .where(eq(releaseCommits.releaseId, releaseId))
        .pipe(atDatabase)
      if (prepared.length === 0) return 0
      const [releaseRow] = yield* db
        .select({ organizationId: releases.organizationId })
        .from(releases)
        .where(eq(releases.id, releaseId))
        .limit(1)
        .pipe(atDatabase)
      if (releaseRow === undefined) return yield* new CorruptError({ reason: "Release 不存在" })
      const stored = yield* db
        .insert(commits)
        .values(
          prepared.map((commit) => ({
            organizationId: releaseRow.organizationId,
            repository: commit.repository,
            key: commit.id,
            message: Option.getOrNull(commit.message),
            authorName: Option.getOrNull(commit.authorName),
            authorEmail: Option.getOrNull(commit.authorEmail),
            committedAt: toNullableDate(commit.committedAt),
          })),
        )
        .onConflictDoUpdate({
          target: [commits.organizationId, commits.repository, commits.key],
          set: {
            message: sql`coalesce(excluded.message, ${commits.message})`,
            authorName: sql`coalesce(excluded.author_name, ${commits.authorName})`,
            authorEmail: sql`coalesce(excluded.author_email, ${commits.authorEmail})`,
            committedAt: sql`coalesce(excluded.committed_at, ${commits.committedAt})`,
          },
        })
        .returning({ id: commits.id, key: commits.key, repository: commits.repository })
        .pipe(atDatabase)
      const idByCommit = new Map(stored.map((row) => [`${row.repository}\u0000${row.key}`, row.id]))
      const fileChanges: { commitId: string; filename: string; type: CommitFileChangeType }[] = []
      const links: { releaseId: ReleaseId; commitId: string; order: number }[] = []
      for (const [index, commit] of prepared.entries()) {
        const commitId = idByCommit.get(`${commit.repository}\u0000${commit.id}`)
        if (commitId === undefined) return yield* new CorruptError({ reason: "提交写入后读取为空" })
        links.push({ releaseId, commitId, order: index })
        for (const file of commit.patchSet) {
          fileChanges.push({ commitId, filename: file.path, type: file.type })
        }
      }
      if (fileChanges.length > 0) {
        yield* db
          .insert(commitFileChanges)
          .values(fileChanges)
          .onConflictDoNothing()
          .pipe(atDatabase)
      }
      yield* db.insert(releaseCommits).values(links).pipe(atDatabase)
      return prepared.length
    }),

    clearCommits: Effect.fn("ReleaseStore.clearCommits")(function* (releaseId) {
      yield* (yield* Db)
        .delete(releaseCommits)
        .where(eq(releaseCommits.releaseId, releaseId))
        .pipe(atDatabase)
    }),

    commitsForRelease: Effect.fn("ReleaseStore.commitsForRelease")(function* (releaseId) {
      return yield* queryReleaseCommits(yield* Db, releaseId)
    }),

    fileChangesForRelease: Effect.fn("ReleaseStore.fileChangesForRelease")(function* (releaseId) {
      const rows = yield* (yield* Db)
        .select({
          filename: commitFileChanges.filename,
          type: commitFileChanges.type,
          commit_id: commits.key,
          commit_message: commits.message,
          author_name: commits.authorName,
          repository: commits.repository,
        })
        .from(releaseCommits)
        .innerJoin(commits, eq(commits.id, releaseCommits.commitId))
        .innerJoin(commitFileChanges, eq(commitFileChanges.commitId, commits.id))
        .where(eq(releaseCommits.releaseId, releaseId))
        .orderBy(asc(commitFileChanges.filename), asc(releaseCommits.order))
        .pipe(atDatabase)
      return yield* decodeFileChanges(rows).pipe(atDecode)
    }),

    createDeploy: Effect.fn("ReleaseStore.createDeploy")(function* (input) {
      const db = yield* Db
      const finished = toDate(input.dateFinished)
      const [row] = yield* db
        .insert(deploys)
        .values({
          organizationId: input.organizationId,
          releaseId: input.releaseId,
          environment: input.environment,
          name: Option.getOrNull(input.name),
          url: Option.getOrNull(input.url),
          dateStarted: toNullableDate(input.dateStarted),
          dateFinished: finished,
        })
        .returning(deployColumns)
        .pipe(atDatabase)
      if (row === undefined) return yield* new CorruptError({ reason: "部署写入后读取为空" })
      if (input.projectIds.length > 0) {
        yield* db
          .insert(releaseProjectEnvironments)
          .values(
            input.projectIds.map((projectId) => ({
              releaseId: input.releaseId,
              projectId,
              environment: input.environment,
              firstSeen: finished,
              lastSeen: finished,
              lastDeployId: row.id,
            })),
          )
          .onConflictDoUpdate({
            target: [
              releaseProjectEnvironments.releaseId,
              releaseProjectEnvironments.projectId,
              releaseProjectEnvironments.environment,
            ],
            set: { lastDeployId: row.id },
          })
          .pipe(atDatabase)
      }
      return yield* decodeDeploy(row).pipe(atDecode)
    }),

    deploysForRelease: Effect.fn("ReleaseStore.deploysForRelease")(
      function* (releaseId, projectId) {
        const rows = yield* (yield* Db)
          .select(deployColumns)
          .from(deploys)
          .where(
            and(
              eq(deploys.releaseId, releaseId),
              whenSome(
                projectId,
                (value) =>
                  sql`exists (select 1 from release_project_environments where release_project_environments.last_deploy_id = ${deploys.id} and release_project_environments.release_id = ${releaseId} and release_project_environments.project_id = ${value})`,
              ),
            ),
          )
          .orderBy(desc(deploys.dateFinished), desc(deploys.id))
          .pipe(atDatabase)
        return yield* decodeDeploys(rows).pipe(atDecode)
      },
    ),
  }),
)
