import { CorruptError, UnavailableError } from "@watchpost/failure"
import { groupReleases } from "@watchpost/issues/postgres/schema"
import { atDatabase, atDecode, Db, type Queryable, toDate } from "@watchpost/postgres"
import { projects } from "@watchpost/projects/postgres/schema"
import { and, desc, eq, inArray, lt, max, sql } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"

import {
  ReleaseIdSchema,
  ReleaseVersionSchema,
  type IssueRelease,
  type ListReleasesRequest,
  type ReleaseId,
  type ReleaseSummary,
} from "../model.ts"
import { ReleaseStore, type EnsureReleaseInput, type NewIssueInput } from "../release-store.ts"
import { releaseProjectEnvironments, releaseProjects, releases } from "./schema.ts"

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
  readonly firstSeen: Date
  readonly lastSeen: Date
  readonly newGroups: number
}

const summaryColumns = {
  id: releases.id,
  version: releases.version,
  createdAt: releases.createdAt,
  releasedAt: releases.releasedAt,
  firstSeen: releaseProjects.firstSeen,
  lastSeen: releaseProjects.lastSeen,
  newGroups: releaseProjects.newGroups,
}

const seconds = (value: Date): number => value.getTime() / 1000

const toSummary = (row: SummaryRow): ReleaseSummary => ({
  version: row.version,
  created_at: seconds(row.createdAt),
  released_at: Option.map(Option.fromNullishOr(row.releasedAt), seconds),
  first_seen: seconds(row.firstSeen),
  last_seen: seconds(row.lastSeen),
  new_groups: row.newGroups,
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
      sql`(${releases.createdAt}, ${releases.id}) < (${new Date(value.timestamp)}, ${value.id}::uuid)`,
  })
  const rows = yield* db
    .select(summaryColumns)
    .from(releaseProjects)
    .innerJoin(releases, eq(releases.id, releaseProjects.releaseId))
    .where(and(eq(releaseProjects.projectId, request.projectId), filter, cursor))
    .orderBy(desc(releases.createdAt), desc(releases.id))
    .limit(request.limit + 1)
    .pipe(atDatabase)
  const selected = rows.slice(0, request.limit)
  const last = selected.at(-1)
  return {
    releases: selected.map(toSummary),
    nextCursor:
      rows.length > request.limit && last !== undefined
        ? Option.some({ timestamp: last.createdAt.getTime(), id: last.id })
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

export const postgres = Layer.succeed(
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
    issueReleases: Effect.fn("ReleaseStore.issueReleases")(function* (projectId, issueId) {
      return yield* issueReleaseRows(yield* Db, projectId, issueId)
    }),
    prune: Effect.fn("ReleaseStore.prune")(function* (before, limit) {
      return yield* pruneReleases(yield* Db, before, limit)
    }),
  }),
)
