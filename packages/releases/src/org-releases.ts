import { CorruptError, type UnavailableError } from "@watchpost/failure"
import { groupReleases, issues } from "@watchpost/issues/db/schema"
import { Db, TxDb, atDatabase, toDate, toNullableDate } from "@watchpost/postgres"
import type { OrganizationId } from "@watchpost/projects"
import { and, desc, eq, exists, inArray, ne, sql } from "drizzle-orm"
import { Effect, Option } from "effect"

import {
  decodeReleaseId,
  findOrgReleaseId,
  orgReleaseWhere,
  organizationReleaseOf,
} from "./projections.ts"
import type {
  CreateReleaseInput,
  DeleteReleaseResult,
  OrganizationRelease,
  UpdateReleaseInput,
} from "./release-store.ts"
import { releaseCommits, releaseProjects, releases } from "./schema.ts"

export const orgReleaseOps = {
  organizationRelease: Effect.fn("ReleaseStore.organizationRelease")(function* (
    organizationId: OrganizationId,
    version: string,
  ) {
    return yield* organizationReleaseOf(yield* Db, organizationId, version)
  }),

  create: Effect.fn("ReleaseStore.create")(function* (input: CreateReleaseInput) {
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
        ? yield* decodeReleaseId(inserted.id)
        : Option.getOrUndefined(yield* findOrgReleaseId(db, input.organizationId, input.version))
    if (releaseId === undefined) return yield* new CorruptError({ reason: "Release 创建后不存在" })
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

  update: Effect.fn("ReleaseStore.update")(function* (
    organizationId: OrganizationId,
    version: string,
    changes: UpdateReleaseInput,
  ) {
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

  delete: Effect.fn("ReleaseStore.delete")(function* (
    organizationId: OrganizationId,
    version: string,
  ): Effect.fn.Return<DeleteReleaseResult, CorruptError | UnavailableError, TxDb> {
    const db = yield* TxDb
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

  previousWithCommits: Effect.fn("ReleaseStore.previousWithCommits")(function* (
    organizationId: OrganizationId,
    version: string,
  ) {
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
          ne(releases.id, target.value.id),
          sql`coalesce(${releases.releasedAt}, ${releases.createdAt}) <= ${startDate}`,
          exists(
            db
              .select({ value: sql`1` })
              .from(releaseCommits)
              .where(eq(releaseCommits.releaseId, releases.id)),
          ),
          exists(
            db
              .select({ value: sql`1` })
              .from(releaseProjects)
              .where(
                and(
                  eq(releaseProjects.releaseId, releases.id),
                  inArray(releaseProjects.projectId, projectIds),
                ),
              ),
          ),
        ),
      )
      .orderBy(sql`coalesce(${releases.releasedAt}, ${releases.createdAt}) desc`, desc(releases.id))
      .limit(1)
      .pipe(atDatabase)
    return row === undefined
      ? Option.none()
      : yield* organizationReleaseOf(db, organizationId, row.version)
  }),
}
