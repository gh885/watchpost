import { CorruptError, UnavailableError } from "@watchpost/failure"
import { groupReleases, issues } from "@watchpost/issues/db/schema"
import { atDatabase, atDecode, Db, type Queryable, toDate } from "@watchpost/postgres"
import { ProjectIdSchema } from "@watchpost/projects"
import { projects } from "@watchpost/projects/db/schema"
import { and, asc, desc, eq, inArray, lt, max, sql } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"

import {
  prepareReleaseCommits,
  ReleaseIdSchema,
  ReleaseVersionSchema,
  type IssueRelease,
  type ListReleasesRequest,
  type ReleaseCommit,
  type ReleaseCommitInput,
  type ReleaseDeploy,
  type ReleaseFileChange,
  type ReleaseId,
  type ReleaseSummary,
} from "./index.ts"
import {
  ReleaseStore,
  type CreateReleaseInput,
  type DeleteReleaseResult,
  type DeployInput,
  type EnsureReleaseInput,
  type NewIssueInput,
  type OrganizationRelease,
  type UpdateReleaseInput,
} from "./service.ts"
import {
  commitFileChanges,
  commits,
  deploys,
  releaseCommits,
  releaseProjectEnvironments,
  releaseProjects,
  releases,
} from "./tables.ts"

const decodeProjectId = Schema.decodeUnknownEffect(ProjectIdSchema)

const organizationOf = Effect.fn("releases.organizationOf")(function* (
  db: Queryable,
  projectId: string,
) {
  const rows = yield* db
    .select({ organizationId: projects.organizationId })
    .from(projects)
    .where(eq(projects.id, projectId))
    .pipe(atDatabase)
  const row = rows[0]
  if (row === undefined) return yield* new CorruptError({ reason: "项目不存在" })
  return row.organizationId
})

const releaseId = Effect.fn("releases.releaseId")(function* (
  db: Queryable,
  input: {
    readonly organizationId: string
    readonly version: string
    readonly at: Date
  },
) {
  yield* db
    .insert(releases)
    .values({
      organizationId: input.organizationId,
      version: input.version,
      createdAt: input.at,
    })
    .onConflictDoNothing()
    .pipe(atDatabase)
  const rows = yield* db
    .select({ id: releases.id })
    .from(releases)
    .where(
      and(eq(releases.organizationId, input.organizationId), eq(releases.version, input.version)),
    )
    .pipe(atDatabase)
  const row = rows[0]
  if (row === undefined) return yield* new UnavailableError({ reason: "Release 写入没有找到行" })
  return yield* Schema.decodeEffect(ReleaseIdSchema)(row.id).pipe(atDecode)
})

const ensureRelease = Effect.fn("releases.ensure")(function* (input: EnsureReleaseInput) {
  const version = Schema.decodeOption(ReleaseVersionSchema)(input.version)
  if (Option.isNone(version)) {
    yield* Effect.logWarning("跳过非法 release 版本", { version: input.version })
    return Option.none()
  }
  const db = yield* Db
  const organizationId = yield* organizationOf(db, input.projectId)
  const at = toDate(input.timestamp)
  const id = yield* releaseId(db, { organizationId, version: version.value, at })
  const environment = Option.getOrElse(input.environment, () => "")

  yield* db
    .insert(releaseProjects)
    .values({
      releaseId: id,
      projectId: input.projectId,
      firstSeen: at,
      lastSeen: at,
    })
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

  const rows = yield* db
    .select({ createdAt: releases.createdAt })
    .from(releases)
    .where(eq(releases.id, id))
    .limit(1)
    .pipe(atDatabase)
  const created = rows[0]
  if (created === undefined) return yield* new CorruptError({ reason: "Release 写入后读取为空" })
  return Option.some({ id, createdAt: seconds(created.createdAt) })
})

const markNewIssue = Effect.fn("releases.markNewIssue")(function* (input: NewIssueInput) {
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
})

type SummaryRow = {
  readonly id: string
  readonly version: string
  readonly createdAt: Date
  readonly releasedAt: Date | null
  readonly url: string | null
  readonly status: ReleaseSummary["status"]
  readonly firstSeen: Date
  readonly lastSeen: Date
  readonly newGroups: number
  readonly commitCount: number
  readonly deployCount: number
}

const commitCountOf = sql<number>`(select count(*)::int from release_commits where release_commits.release_id = ${releases.id})`

const deployCountOf = sql<number>`(select count(*)::int from deploys where deploys.release_id = ${releases.id})`

const summaryColumns = {
  id: releases.id,
  version: releases.version,
  createdAt: releases.createdAt,
  releasedAt: releases.releasedAt,
  url: releases.url,
  status: releases.status,
  firstSeen: releaseProjects.firstSeen,
  lastSeen: releaseProjects.lastSeen,
  newGroups: releaseProjects.newGroups,
  commitCount: commitCountOf.mapWith(Number),
  deployCount: deployCountOf.mapWith(Number),
}

const seconds = (value: Date): number => value.getTime() / 1000

const toSummary = (row: SummaryRow): ReleaseSummary => ({
  version: row.version,
  created_at: seconds(row.createdAt),
  released_at: Option.map(Option.fromNullishOr(row.releasedAt), seconds),
  url: Option.fromNullishOr(row.url),
  status: row.status,
  first_seen: seconds(row.firstSeen),
  last_seen: seconds(row.lastSeen),
  new_groups: row.newGroups,
  commit_count: row.commitCount,
  deploy_count: row.deployCount,
})

const releaseScoped = (projectId: string) =>
  and(eq(releaseProjects.projectId, projectId), eq(releaseProjects.releaseId, releases.id))

const listReleases = Effect.fn("releases.list")(function* (
  db: Queryable,
  request: ListReleasesRequest,
) {
  const filter = Option.match(request.query, {
    onNone: () => undefined,
    onSome: (query) => sql`${releases.version} ilike ${`%${query}%`}`,
  })
  const cursor = Option.match(request.cursor, {
    onNone: () => undefined,
    onSome: (value) =>
      sql`(coalesce(${releases.releasedAt}, ${releases.createdAt}), ${releases.id}) < (${new Date(value.timestamp)}, ${value.id}::uuid)`,
  })
  const rows = yield* db
    .select(summaryColumns)
    .from(releaseProjects)
    .innerJoin(releases, eq(releases.id, releaseProjects.releaseId))
    .where(and(eq(releaseProjects.projectId, request.projectId), filter, cursor))
    .orderBy(sql`coalesce(${releases.releasedAt}, ${releases.createdAt}) desc`, desc(releases.id))
    .limit(request.limit + 1)
    .pipe(atDatabase)
  const selected = rows.slice(0, request.limit)
  const last = selected.at(-1)
  return {
    releases: selected.map(toSummary),
    nextCursor:
      rows.length > request.limit && last !== undefined
        ? Option.some({
            timestamp: (last.releasedAt ?? last.createdAt).getTime(),
            id: last.id,
          })
        : Option.none(),
  }
})

const findRelease = Effect.fn("releases.find")(function* (
  db: Queryable,
  projectId: string,
  version: string,
) {
  const rows = yield* db
    .select({ id: releases.id })
    .from(releaseProjects)
    .innerJoin(releases, eq(releases.id, releaseProjects.releaseId))
    .where(and(eq(releaseProjects.projectId, projectId), eq(releases.version, version)))
    .limit(1)
    .pipe(atDatabase)
  const row = rows[0]
  if (row === undefined) return Option.none()
  return Option.some(yield* Schema.decodeEffect(ReleaseIdSchema)(row.id).pipe(atDecode))
})

const releaseDetail = Effect.fn("releases.detail")(function* (
  db: Queryable,
  projectId: string,
  version: string,
) {
  const rows = yield* db
    .select(summaryColumns)
    .from(releaseProjects)
    .innerJoin(releases, eq(releases.id, releaseProjects.releaseId))
    .where(and(eq(releaseProjects.projectId, projectId), eq(releases.version, version)))
    .limit(1)
    .pipe(atDatabase)
  const row = rows[0]
  if (row === undefined) return Option.none()
  return Option.some(toSummary(row))
})

const setReleaseStatus = Effect.fn("releases.setStatus")(function* (
  db: Queryable,
  projectId: string,
  version: string,
  status: ReleaseSummary["status"],
) {
  const found = yield* findRelease(db, projectId, version)
  if (Option.isNone(found)) return Option.none()
  yield* db.update(releases).set({ status }).where(eq(releases.id, found.value)).pipe(atDatabase)
  return yield* releaseDetail(db, projectId, version)
})

const issueReleaseRows = Effect.fn("releases.issueReleases")(function* (
  db: Queryable,
  projectId: string,
  issueId: string,
) {
  const rows = yield* db
    .select({
      version: releases.version,
      environment: groupReleases.environment,
      firstSeen: groupReleases.firstSeen,
      lastSeen: groupReleases.lastSeen,
    })
    .from(groupReleases)
    .innerJoin(releases, eq(releases.id, groupReleases.releaseId))
    .innerJoin(releaseProjects, releaseScoped(projectId))
    .where(eq(groupReleases.issueId, issueId))
    .orderBy(desc(groupReleases.lastSeen))
    .limit(50)
    .pipe(atDatabase)
  return rows.map((row): IssueRelease => ({
    version: row.version,
    environment: row.environment,
    first_seen: seconds(row.firstSeen),
    last_seen: seconds(row.lastSeen),
  }))
})

const pruneReleases = Effect.fn("releases.prune")(function* (
  db: Queryable,
  before: Date,
  limit: number,
) {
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
  const decoded: ReleaseId[] = []
  for (const id of ids) {
    const parsed = Schema.decodeOption(ReleaseIdSchema)(id)
    if (Option.isSome(parsed)) decoded.push(parsed.value)
  }
  return decoded
})

const commitFromRow = (row: {
  readonly key: string
  readonly repository: string
  readonly message: string | null
  readonly authorName: string | null
  readonly authorEmail: string | null
  readonly committedAt: Date | null
}): ReleaseCommit => ({
  id: row.key,
  repository: row.repository,
  message: Option.fromNullishOr(row.message),
  author_name: Option.fromNullishOr(row.authorName),
  author_email: Option.fromNullishOr(row.authorEmail),
  committed_at: Option.map(Option.fromNullishOr(row.committedAt), seconds),
})

const lastCommitOf = Effect.fnUntraced(function* (db: Queryable, releaseIdValue: string) {
  const rows = yield* db
    .select({
      key: commits.key,
      repository: commits.repository,
      message: commits.message,
      authorName: commits.authorName,
      authorEmail: commits.authorEmail,
      committedAt: commits.committedAt,
    })
    .from(releaseCommits)
    .innerJoin(commits, eq(commits.id, releaseCommits.commitId))
    .where(eq(releaseCommits.releaseId, releaseIdValue))
    .orderBy(asc(releaseCommits.order))
    .limit(1)
    .pipe(atDatabase)
  const row = rows[0]
  if (row === undefined) return Option.none()
  return Option.some(commitFromRow(row))
})

const organizationReleaseOf = Effect.fnUntraced(function* (
  db: Queryable,
  organizationId: string,
  version: string,
) {
  const rows = yield* db
    .select({
      id: releases.id,
      version: releases.version,
      createdAt: releases.createdAt,
      releasedAt: releases.releasedAt,
      url: releases.url,
      status: releases.status,
      commitCount: commitCountOf.mapWith(Number),
      deployCount: deployCountOf.mapWith(Number),
    })
    .from(releases)
    .where(and(eq(releases.organizationId, organizationId), eq(releases.version, version)))
    .limit(1)
    .pipe(atDatabase)
  const row = rows[0]
  if (row === undefined) return Option.none()
  const id = yield* Schema.decodeEffect(ReleaseIdSchema)(row.id).pipe(atDecode)
  const projectRows = yield* db
    .select({
      projectId: releaseProjects.projectId,
      slug: projects.slug,
      newGroups: releaseProjects.newGroups,
      firstSeen: releaseProjects.firstSeen,
      lastSeen: releaseProjects.lastSeen,
    })
    .from(releaseProjects)
    .innerJoin(projects, eq(projects.id, releaseProjects.projectId))
    .where(eq(releaseProjects.releaseId, id))
    .orderBy(asc(projects.slug))
    .pipe(atDatabase)
  const projectSummaries = []
  for (const project of projectRows) {
    const projectId = yield* decodeProjectId(project.projectId).pipe(atDecode)
    projectSummaries.push({
      projectId,
      slug: project.slug,
      newGroups: project.newGroups,
      firstSeen: seconds(project.firstSeen),
      lastSeen: seconds(project.lastSeen),
    })
  }
  const lastEvent = projectSummaries.reduce<number | undefined>(
    (latest, project) =>
      latest === undefined || project.lastSeen > latest ? project.lastSeen : latest,
    undefined,
  )
  return Option.some({
    id,
    version: row.version,
    createdAt: seconds(row.createdAt),
    releasedAt: Option.map(Option.fromNullishOr(row.releasedAt), seconds),
    url: Option.fromNullishOr(row.url),
    status: row.status,
    projects: projectSummaries,
    lastEvent: Option.fromUndefinedOr(lastEvent),
    commitCount: row.commitCount,
    deployCount: row.deployCount,
    lastCommit: yield* lastCommitOf(db, id),
  } satisfies OrganizationRelease)
})

const organizationRelease = Effect.fn("releases.organizationRelease")(function* (
  db: Queryable,
  organizationId: string,
  version: string,
) {
  return yield* organizationReleaseOf(db, organizationId, version)
})

const createRelease = Effect.fn("releases.create")(function* (input: CreateReleaseInput) {
  const db = yield* Db
  const at = toDate(input.createdAt)
  const inserted = yield* db
    .insert(releases)
    .values({
      organizationId: input.organizationId,
      version: input.version,
      createdAt: at,
      url: Option.getOrNull(input.url),
      releasedAt: Option.match(input.releasedAt, {
        onNone: () => null,
        onSome: (value) => toDate(value),
      }),
      status: Option.getOrElse(input.status, () => "open"),
    })
    .onConflictDoNothing()
    .returning({ id: releases.id })
    .pipe(atDatabase)
  const created = inserted.length > 0
  if (!created && Option.isSome(input.status)) {
    const status = input.status.value
    yield* db
      .update(releases)
      .set({ status })
      .where(
        and(eq(releases.organizationId, input.organizationId), eq(releases.version, input.version)),
      )
      .pipe(atDatabase)
  }
  if (input.projectIds.length > 0) {
    const rows = yield* db
      .select({ id: releases.id })
      .from(releases)
      .where(
        and(eq(releases.organizationId, input.organizationId), eq(releases.version, input.version)),
      )
      .limit(1)
      .pipe(atDatabase)
    const found = rows[0]
    if (found === undefined) return yield* new CorruptError({ reason: "Release 创建后不存在" })
    yield* db
      .insert(releaseProjects)
      .values(
        input.projectIds.map((projectId) => ({
          releaseId: found.id,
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
})

const updateRelease = Effect.fn("releases.update")(function* (
  db: Queryable,
  organizationId: string,
  version: string,
  changes: UpdateReleaseInput,
) {
  const existing = yield* organizationReleaseOf(db, organizationId, version)
  if (Option.isNone(existing)) return Option.none()
  const set: Partial<{
    url: string | null
    releasedAt: Date | null
    status: OrganizationRelease["status"]
  }> = {}
  if (Option.isSome(changes.url)) set.url = changes.url.value
  if (Option.isSome(changes.releasedAt)) set.releasedAt = toDate(changes.releasedAt.value)
  if (Option.isSome(changes.status)) set.status = changes.status.value
  if (Object.keys(set).length > 0) {
    yield* db.update(releases).set(set).where(eq(releases.id, existing.value.id)).pipe(atDatabase)
  }
  return yield* organizationReleaseOf(db, organizationId, version)
})

const deleteRelease = Effect.fn("releases.delete")(function* (
  db: Queryable,
  organizationId: string,
  version: string,
) {
  const existing = yield* organizationReleaseOf(db, organizationId, version)
  if (Option.isNone(existing)) return "missing" satisfies DeleteReleaseResult
  const active = yield* db
    .select({ issueId: groupReleases.issueId })
    .from(groupReleases)
    .innerJoin(issues, eq(issues.id, groupReleases.issueId))
    .where(and(eq(groupReleases.releaseId, existing.value.id), eq(issues.status, "unresolved")))
    .limit(1)
    .pipe(atDatabase)
  if (active.length > 0) return "unsafe" satisfies DeleteReleaseResult
  yield* db
    .delete(groupReleases)
    .where(eq(groupReleases.releaseId, existing.value.id))
    .pipe(atDatabase)
  yield* db.delete(releases).where(eq(releases.id, existing.value.id)).pipe(atDatabase)
  return "deleted" satisfies DeleteReleaseResult
})

const previousRelease = Effect.fn("releases.previousRelease")(function* (
  db: Queryable,
  organizationId: string,
  target: OrganizationRelease,
) {
  const projectIds = target.projects.map((project) => project.projectId)
  if (projectIds.length === 0) return Option.none()
  const startDate = toDate(Option.getOrElse(target.releasedAt, () => target.createdAt))
  const rows = yield* db
    .select({ id: releases.id, version: releases.version })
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
    .orderBy(sql`coalesce(${releases.releasedAt}, ${releases.createdAt}) desc`, desc(releases.id))
    .limit(1)
    .pipe(atDatabase)
  const row = rows[0]
  if (row === undefined) return Option.none()
  return yield* organizationReleaseOf(db, organizationId, row.version)
})

const previousWithCommits = Effect.fn("releases.previousWithCommits")(function* (
  db: Queryable,
  organizationId: string,
  version: string,
) {
  const target = yield* organizationReleaseOf(db, organizationId, version)
  if (Option.isNone(target)) return Option.none()
  return yield* previousRelease(db, organizationId, target.value)
})

const setCommits = Effect.fn("releases.setCommits")(function* (
  db: Queryable,
  releaseIdValue: ReleaseId,
  inputs: readonly ReleaseCommitInput[],
) {
  const prepared = prepareReleaseCommits(inputs)
  yield* db
    .delete(releaseCommits)
    .where(eq(releaseCommits.releaseId, releaseIdValue))
    .pipe(atDatabase)
  if (prepared.length === 0) return 0
  const releaseRows = yield* db
    .select({ organizationId: releases.organizationId })
    .from(releases)
    .where(eq(releases.id, releaseIdValue))
    .limit(1)
    .pipe(atDatabase)
  const releaseRow = releaseRows[0]
  if (releaseRow === undefined) return yield* new CorruptError({ reason: "Release 不存在" })
  const values = prepared.map((commit) => ({
    organizationId: releaseRow.organizationId,
    repository: commit.repository,
    key: commit.id,
    message: Option.getOrNull(commit.message),
    authorName: Option.getOrNull(commit.authorName),
    authorEmail: Option.getOrNull(commit.authorEmail),
    committedAt: Option.match(commit.committedAt, {
      onNone: () => null,
      onSome: (value) => toDate(value),
    }),
  }))
  const stored = yield* db
    .insert(commits)
    .values(values)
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
  const idByCommit = new Map<string, string>(
    stored.map((row) => [`${row.repository}\u0000${row.key}`, row.id]),
  )
  const fileChanges = []
  for (const commit of prepared) {
    const key = `${commit.repository}\u0000${commit.id}`
    const commitId = idByCommit.get(key)
    if (commitId === undefined) return yield* new CorruptError({ reason: "提交写入后读取为空" })
    for (const file of commit.patchSet) {
      fileChanges.push({ commitId, filename: file.path, type: file.type })
    }
  }
  if (fileChanges.length > 0) {
    yield* db.insert(commitFileChanges).values(fileChanges).onConflictDoNothing().pipe(atDatabase)
  }
  yield* db
    .insert(releaseCommits)
    .values(
      prepared.map((commit, index) => ({
        releaseId: releaseIdValue,
        commitId: idByCommit.get(`${commit.repository}\u0000${commit.id}`) ?? "",
        order: index,
      })),
    )
    .pipe(atDatabase)
  return prepared.length
})

const clearCommits = Effect.fn("releases.clearCommits")(function* (
  db: Queryable,
  releaseIdValue: ReleaseId,
) {
  yield* db
    .delete(releaseCommits)
    .where(eq(releaseCommits.releaseId, releaseIdValue))
    .pipe(atDatabase)
})

const commitsForRelease = Effect.fn("releases.commitsForRelease")(function* (
  db: Queryable,
  releaseIdValue: ReleaseId,
) {
  const rows = yield* db
    .select({
      key: commits.key,
      repository: commits.repository,
      message: commits.message,
      authorName: commits.authorName,
      authorEmail: commits.authorEmail,
      committedAt: commits.committedAt,
    })
    .from(releaseCommits)
    .innerJoin(commits, eq(commits.id, releaseCommits.commitId))
    .where(eq(releaseCommits.releaseId, releaseIdValue))
    .orderBy(asc(releaseCommits.order))
    .pipe(atDatabase)
  return rows.map(commitFromRow)
})

const fileChangesForRelease = Effect.fn("releases.fileChangesForRelease")(function* (
  db: Queryable,
  releaseIdValue: ReleaseId,
) {
  const rows = yield* db
    .select({
      filename: commitFileChanges.filename,
      type: commitFileChanges.type,
      commitKey: commits.key,
      commitMessage: commits.message,
      authorName: commits.authorName,
      repository: commits.repository,
    })
    .from(releaseCommits)
    .innerJoin(commits, eq(commits.id, releaseCommits.commitId))
    .innerJoin(commitFileChanges, eq(commitFileChanges.commitId, commits.id))
    .where(eq(releaseCommits.releaseId, releaseIdValue))
    .orderBy(asc(commitFileChanges.filename), asc(releaseCommits.order))
    .pipe(atDatabase)
  return rows.map((row): ReleaseFileChange => ({
    filename: row.filename,
    type: row.type,
    commit_id: row.commitKey,
    commit_message: Option.fromNullishOr(row.commitMessage),
    author_name: Option.fromNullishOr(row.authorName),
    repository: row.repository,
  }))
})

const deployFromRow = (row: {
  readonly id: string
  readonly environment: string
  readonly name: string | null
  readonly url: string | null
  readonly dateStarted: Date | null
  readonly dateFinished: Date
}): ReleaseDeploy => ({
  id: row.id,
  environment: row.environment,
  name: Option.fromNullishOr(row.name),
  url: Option.fromNullishOr(row.url),
  date_started: Option.map(Option.fromNullishOr(row.dateStarted), seconds),
  date_finished: seconds(row.dateFinished),
})

const deployColumns = {
  id: deploys.id,
  environment: deploys.environment,
  name: deploys.name,
  url: deploys.url,
  dateStarted: deploys.dateStarted,
  dateFinished: deploys.dateFinished,
}

const createDeploy = Effect.fn("releases.createDeploy")(function* (input: DeployInput) {
  const db = yield* Db
  const finished = toDate(input.dateFinished)
  const inserted = yield* db
    .insert(deploys)
    .values({
      organizationId: input.organizationId,
      releaseId: input.releaseId,
      environment: input.environment,
      name: Option.getOrNull(input.name),
      url: Option.getOrNull(input.url),
      dateStarted: Option.match(input.dateStarted, {
        onNone: () => null,
        onSome: (value) => toDate(value),
      }),
      dateFinished: finished,
    })
    .returning(deployColumns)
    .pipe(atDatabase)
  const row = inserted[0]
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
  return deployFromRow(row)
})

const deploysForRelease = Effect.fn("releases.deploysForRelease")(function* (
  db: Queryable,
  releaseIdValue: ReleaseId,
  projectId: Option.Option<string>,
) {
  const projectFilter = Option.match(projectId, {
    onNone: () => undefined,
    onSome: (value) =>
      sql`exists (select 1 from release_project_environments where release_project_environments.last_deploy_id = ${deploys.id} and release_project_environments.release_id = ${releaseIdValue} and release_project_environments.project_id = ${value})`,
  })
  const rows = yield* db
    .select(deployColumns)
    .from(deploys)
    .where(and(eq(deploys.releaseId, releaseIdValue), projectFilter))
    .orderBy(desc(deploys.dateFinished), desc(deploys.id))
    .pipe(atDatabase)
  return rows.map(deployFromRow)
})

export const releaseStoreLayer = Layer.succeed(
  ReleaseStore,
  ReleaseStore.of({
    ensure: Effect.fn("ReleaseStore.ensure")(function* (input) {
      return yield* ensureRelease(input)
    }),
    markNewIssue: Effect.fn("ReleaseStore.markNewIssue")(function* (input) {
      return yield* markNewIssue(input)
    }),
    list: Effect.fn("ReleaseStore.list")(function* (request) {
      return yield* listReleases(yield* Db, request)
    }),
    find: Effect.fn("ReleaseStore.find")(function* (projectId, version) {
      return yield* findRelease(yield* Db, projectId, version)
    }),
    detail: Effect.fn("ReleaseStore.detail")(function* (projectId, version) {
      return yield* releaseDetail(yield* Db, projectId, version)
    }),
    setStatus: Effect.fn("ReleaseStore.setStatus")(function* (projectId, version, status) {
      return yield* setReleaseStatus(yield* Db, projectId, version, status)
    }),
    issueReleases: Effect.fn("ReleaseStore.issueReleases")(function* (projectId, issueId) {
      return yield* issueReleaseRows(yield* Db, projectId, issueId)
    }),
    prune: Effect.fn("ReleaseStore.prune")(function* (before, limit) {
      return yield* pruneReleases(yield* Db, before, limit)
    }),
    organizationRelease: Effect.fn("ReleaseStore.organizationRelease")(
      function* (organizationId, version) {
        return yield* organizationRelease(yield* Db, organizationId, version)
      },
    ),
    create: Effect.fn("ReleaseStore.create")(function* (input) {
      return yield* createRelease(input)
    }),
    update: Effect.fn("ReleaseStore.update")(function* (organizationId, version, changes) {
      return yield* updateRelease(yield* Db, organizationId, version, changes)
    }),
    delete: Effect.fn("ReleaseStore.delete")(function* (organizationId, version) {
      return yield* deleteRelease(yield* Db, organizationId, version)
    }),
    previousWithCommits: Effect.fn("ReleaseStore.previousWithCommits")(
      function* (organizationId, version) {
        return yield* previousWithCommits(yield* Db, organizationId, version)
      },
    ),
    setCommits: Effect.fn("ReleaseStore.setCommits")(function* (releaseIdValue, inputs) {
      return yield* setCommits(yield* Db, releaseIdValue, inputs)
    }),
    clearCommits: Effect.fn("ReleaseStore.clearCommits")(function* (releaseIdValue) {
      return yield* clearCommits(yield* Db, releaseIdValue)
    }),
    commitsForRelease: Effect.fn("ReleaseStore.commitsForRelease")(function* (releaseIdValue) {
      return yield* commitsForRelease(yield* Db, releaseIdValue)
    }),
    fileChangesForRelease: Effect.fn("ReleaseStore.fileChangesForRelease")(
      function* (releaseIdValue) {
        return yield* fileChangesForRelease(yield* Db, releaseIdValue)
      },
    ),
    createDeploy: Effect.fn("ReleaseStore.createDeploy")(function* (input) {
      return yield* createDeploy(input)
    }),
    deploysForRelease: Effect.fn("ReleaseStore.deploysForRelease")(
      function* (releaseIdValue, projectId) {
        return yield* deploysForRelease(yield* Db, releaseIdValue, projectId)
      },
    ),
  }),
)
