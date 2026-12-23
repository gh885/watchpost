import { CorruptError, UnavailableError } from "@watchpost/failure"
import type { IssueId } from "@watchpost/issues"
import { groupReleases, issues } from "@watchpost/issues/db/schema"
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
  toDate,
  whenSome,
} from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { projects } from "@watchpost/projects/db/schema"
import { and, desc, eq, inArray, lt, max, sql } from "drizzle-orm"
import { Effect, Option, Schema } from "effect"

import { ReleaseVersionSchema, type ListReleasesRequest, type ReleaseStatus } from "../model.ts"
import type { EnsureReleaseInput, NewIssueInput } from "../service.ts"
import { releaseProjectEnvironments, releaseProjects, releases } from "../tables.ts"
import {
  decodeIssueReleases,
  decodeReleaseId,
  decodeSummaries,
  projectReleaseSummary,
  projectReleaseWhere,
  summaryColumns,
} from "./projections.ts"

export const projectReleaseOps = {
  ensure: Effect.fn("ReleaseStore.ensure")(function* (input: EnsureReleaseInput) {
    const version = Schema.decodeOption(ReleaseVersionSchema)(input.version)
    if (Option.isNone(version)) {
      yield* Effect.logWarning("跳过非法 release 版本", { version: input.version })
      return Option.none()
    }
    const db = yield* TxDb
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
    const id = yield* decodeReleaseId(upserted.id)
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
    const rows = yield* (yield* Db)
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
    const [row] = yield* (yield* Db)
      .select({ id: releases.id })
      .from(releaseProjects)
      .innerJoin(releases, eq(releases.id, releaseProjects.releaseId))
      .where(projectReleaseWhere(projectId, version))
      .limit(1)
      .pipe(atDatabase)
    return row === undefined ? Option.none() : Option.some(yield* decodeReleaseId(row.id))
  }),

  detail: Effect.fn("ReleaseStore.detail")(function* (projectId: ProjectId, version: string) {
    return yield* projectReleaseSummary(yield* Db, projectId, version)
  }),

  setStatus: Effect.fn("ReleaseStore.setStatus")(function* (
    projectId: ProjectId,
    version: string,
    status: ReleaseStatus,
  ) {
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

  issueReleases: Effect.fn("ReleaseStore.issueReleases")(function* (
    projectId: ProjectId,
    issueId: IssueId,
  ) {
    return yield* (yield* Db)
      .select({
        version: releases.version,
        environment: groupReleases.environment,
        first_seen: epochOf(groupReleases.firstSeen),
        last_seen: epochOf(groupReleases.lastSeen),
      })
      .from(groupReleases)
      .innerJoin(issues, and(eq(issues.id, groupReleases.issueId), eq(issues.projectId, projectId)))
      .innerJoin(releases, eq(releases.id, groupReleases.releaseId))
      .innerJoin(
        releaseProjects,
        and(eq(releaseProjects.projectId, projectId), eq(releaseProjects.releaseId, releases.id)),
      )
      .where(eq(groupReleases.issueId, issueId))
      .orderBy(desc(groupReleases.lastSeen))
      .limit(50)
      .pipe(atDatabase, Effect.flatMap(decodeIssueReleases))
  }),

  prune: Effect.fn("ReleaseStore.prune")(function* (before: Date, limit: number) {
    const db = yield* TxDb
    const rows = yield* db
      .select({ id: releases.id })
      .from(releases)
      .leftJoin(releaseProjects, eq(releaseProjects.releaseId, releases.id))
      .groupBy(releases.id)
      .having(lt(sql`coalesce(${max(releaseProjects.lastSeen)}, ${releases.createdAt})`, before))
      .limit(limit)
      .pipe(atDatabase)
    if (rows.length === 0) return { releases: 0, issueLinks: 0 }
    const ids = rows.map((row) => row.id)
    const removedLinks = yield* db
      .delete(groupReleases)
      .where(inArray(groupReleases.releaseId, ids))
      .returning({ issueId: groupReleases.issueId })
      .pipe(atDatabase)
    yield* db.delete(releases).where(inArray(releases.id, ids)).pipe(atDatabase)
    return { releases: ids.length, issueLinks: removedLinks.length }
  }),
}
