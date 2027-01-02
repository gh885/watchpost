import { CorruptError, UnavailableError } from "@watchpost/failure"
import { issueReleaseLinks, removeReleaseLinks } from "@watchpost/issues/db"
import {
  Db,
  TxDb,
  atDatabase,
  containsPattern,
  decodeMsCursorPage,
  epochOf,
  msCursorBefore,
  msCursorEpoch,
  msOrderDesc,
  seenRangeSet,
  toDate,
  whenSome,
} from "@watchpost/postgres"
import { projectsByIds } from "@watchpost/projects/db"
import type { IssueId, ProjectId } from "@watchpost/wire"
import { and, eq, gte, inArray, isNull, lt, notExists, or, sql } from "drizzle-orm"
import { Effect, Option, Schema } from "effect"

import { ReleaseVersionSchema, type ListReleasesRequest, type ReleaseStatus } from "./model.ts"
import {
  decodeFirstReleaseId,
  decodeIssueReleases,
  decodeReleaseId,
  decodeSummaries,
  projectReleaseSummary,
  projectReleaseWhere,
  summaryColumns,
} from "./projections.ts"
import type { EnsureReleaseInput, NewIssueInput } from "./release-store.ts"
import { deploys, releaseProjectEnvironments, releaseProjects, releases } from "./schema.ts"

export const projectReleaseOps = {
  ensure: Effect.fn("ReleaseStore.ensure")(function* (input: EnsureReleaseInput) {
    const version = Schema.decodeOption(ReleaseVersionSchema)(input.version)
    if (Option.isNone(version)) {
      yield* Effect.logWarning("跳过非法 release 版本", { version: input.version })
      return Option.none()
    }
    const db = yield* TxDb
    const [project] = yield* projectsByIds(db, [input.projectId])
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
    const id = yield* decodeReleaseId(upserted.id)
    const environment = Option.getOrElse(input.environment, () => "")

    yield* db
      .insert(releaseProjects)
      .values({ releaseId: id, projectId: input.projectId, firstSeen: at, lastSeen: at })
      .onConflictDoUpdate({
        target: [releaseProjects.releaseId, releaseProjects.projectId],
        set: seenRangeSet(releaseProjects, at),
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
        set: seenRangeSet(releaseProjectEnvironments, at),
      })
      .pipe(atDatabase)

    return Option.some({ id, createdAt: upserted.createdAt })
  }),

  markNewIssue: Effect.fn("ReleaseStore.markNewIssue")(function* (input: NewIssueInput) {
    const db = yield* TxDb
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

  list: Effect.fn("ReleaseStore.list")(function* (request: ListReleasesRequest) {
    const sortExpr = sql`coalesce(${releases.releasedAt}, ${releases.createdAt})`
    const db = yield* Db
    const rows = yield* db
      .select({
        ...summaryColumns,
        id: releases.id,
        cursorAt: msCursorEpoch(sortExpr),
      })
      .from(releaseProjects)
      .innerJoin(releases, eq(releases.id, releaseProjects.releaseId))
      .where(
        and(
          eq(releaseProjects.projectId, request.projectId),
          whenSome(
            request.query,
            (query) => sql`${releases.version} ilike ${containsPattern(query)} escape '\\'`,
          ),
          whenSome(request.cursor, (value) =>
            msCursorBefore(sortExpr, releases.id, value.timestamp, value.id),
          ),
        ),
      )
      .orderBy(...msOrderDesc(sortExpr, releases.id))
      .limit(request.limit + 1)
      .pipe(atDatabase)
    const page = yield* decodeMsCursorPage(rows, request.limit, decodeSummaries)
    return {
      releases: page.items,
      nextCursor: page.nextCursor,
    }
  }),

  find: Effect.fn("ReleaseStore.find")(function* (projectId: ProjectId, version: string) {
    const db = yield* Db
    return yield* db
      .select({ id: releases.id })
      .from(releaseProjects)
      .innerJoin(releases, eq(releases.id, releaseProjects.releaseId))
      .where(projectReleaseWhere(projectId, version))
      .limit(1)
      .pipe(atDatabase, Effect.flatMap(decodeFirstReleaseId))
  }),

  detail: Effect.fn("ReleaseStore.detail")(function* (projectId: ProjectId, version: string) {
    const db = yield* Db
    return yield* projectReleaseSummary(db, projectId, version)
  }),

  setStatus: Effect.fn("ReleaseStore.setStatus")(function* (
    projectId: ProjectId,
    version: string,
    status: ReleaseStatus,
  ) {
    const db = yield* TxDb
    const [row] = yield* db
      .update(releases)
      .set({ status })
      .from(releaseProjects)
      .where(
        and(eq(releases.id, releaseProjects.releaseId), projectReleaseWhere(projectId, version)),
      )
      .returning({ id: releases.id })
      .pipe(atDatabase)
    if (row === undefined) return Option.none()
    return yield* projectReleaseSummary(db, projectId, version)
  }),

  issueReleases: Effect.fn("ReleaseStore.issueReleases")(function* (
    projectId: ProjectId,
    issueId: IssueId,
  ) {
    const db = yield* Db
    const links = yield* issueReleaseLinks(db, projectId, issueId)
    const releaseIds = [...new Set(links.map((link) => link.releaseId))]
    if (releaseIds.length === 0) return []
    const rows = yield* db
      .select({ id: releases.id, version: releases.version })
      .from(releases)
      .innerJoin(
        releaseProjects,
        and(eq(releaseProjects.projectId, projectId), eq(releaseProjects.releaseId, releases.id)),
      )
      .where(inArray(releases.id, releaseIds))
      .pipe(atDatabase)
    const versionOf = new Map(rows.map((row) => [row.id, row.version]))
    const items = links.flatMap((link) => {
      const version = versionOf.get(link.releaseId)
      return version === undefined
        ? []
        : [
            {
              version,
              environment: link.environment,
              first_seen: link.first_seen,
              last_seen: link.last_seen,
            },
          ]
    })
    return yield* decodeIssueReleases(items.slice(0, 50))
  }),

  prune: Effect.fn("ReleaseStore.prune")(function* (before: Date, limit: number) {
    const db = yield* TxDb
    const inactive = and(
      lt(releases.createdAt, before),
      or(isNull(releases.releasedAt), lt(releases.releasedAt, before)),
      notExists(
        db
          .select({ one: sql`1` })
          .from(releaseProjects)
          .where(
            and(eq(releaseProjects.releaseId, releases.id), gte(releaseProjects.lastSeen, before)),
          ),
      ),
      notExists(
        db
          .select({ one: sql`1` })
          .from(deploys)
          .where(and(eq(deploys.releaseId, releases.id), gte(deploys.dateFinished, before))),
      ),
    )
    const candidates = yield* db
      .select({ id: releases.id })
      .from(releases)
      .where(inactive)
      .orderBy(releases.id)
      .limit(limit)
      .for("update", { skipLocked: true })
      .pipe(atDatabase)
    if (candidates.length === 0) return { releases: 0, issueLinks: 0 }
    const removed = yield* db
      .delete(releases)
      .where(
        and(
          inArray(
            releases.id,
            candidates.map((row) => row.id),
          ),
          inactive,
        ),
      )
      .returning({ id: releases.id })
      .pipe(atDatabase)
    const issueLinks = yield* removeReleaseLinks(removed.map((row) => row.id))
    return { releases: removed.length, issueLinks }
  }),
}
