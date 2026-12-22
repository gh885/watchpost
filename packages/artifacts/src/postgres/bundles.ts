import {
  type Database,
  Db,
  type Queryable,
  atDatabase,
  decodeRow,
  decodeRows,
  deleteInBatches,
  epochMillis,
  msCursorBefore,
  msCursorEpoch,
  msTruncated,
  slicePage,
  whenSome,
} from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { and, desc, eq, inArray, lt, notExists, or, sql } from "drizzle-orm"
import { DateTime, Effect, Option, Schema } from "effect"

import { loadBundle } from "../bundle.ts"
import {
  ARTIFACTS_CHUNK_RETENTION_HOURS,
  type BundleDetail,
  type ListBundlesRequest,
} from "../model.ts"
import type { ResolvedBundle } from "../service.ts"
import {
  artifactBlobs,
  artifactBundleFiles,
  artifactBundleProjects,
  artifactBundles,
  artifactChunks,
} from "../tables.ts"

const isUuid = Schema.is(Schema.String.check(Schema.isUUID()))

const SummaryBaseSchema = Schema.Struct({
  bundleId: Schema.String,
  release: Schema.NullOr(Schema.String),
  dist: Schema.NullOr(Schema.String),
  fileCount: Schema.Int,
  size: Schema.Int,
  hasDebugIds: Schema.Boolean,
  dateUploaded: epochMillis,
  expiresAt: epochMillis,
})

const decodeSummary = decodeRow(SummaryBaseSchema)
const decodeBundleSummaries = decodeRows(
  Schema.Struct({ ...SummaryBaseSchema.fields, debugIds: Schema.Array(Schema.String) }),
)

const summaryColumns = {
  bundleId: artifactBundles.id,
  release: artifactBundles.release,
  dist: artifactBundles.dist,
  fileCount: artifactBundles.artifactCount,
  size: artifactBundles.size,
  hasDebugIds: artifactBundles.hasDebugIds,
  dateUploaded: artifactBundles.createdAt,
  expiresAt: artifactBundles.expiresAt,
}

const bundleDebugIdsSql = sql<
  string[]
>`coalesce((select array_agg(distinct ${artifactBundleFiles.debugId}) from ${artifactBundleFiles} where ${artifactBundleFiles.bundleId} = ${artifactBundles.id} and ${artifactBundleFiles.debugId} is not null), '{}')`

export type BundleOpsDeps = {
  readonly db: Queryable
  readonly database: Database["Service"]
}

export const makeBundleOps = ({ db, database }: BundleOpsDeps) => ({
  bundlesForDebugIds: Effect.fn("ArtifactStore.bundlesForDebugIds")(function* (
    projectId: ProjectId,
    debugIds: readonly string[],
  ) {
    if (debugIds.length === 0) return []
    const rows = yield* db
      .select({ debugId: artifactBundleFiles.debugId, content: artifactBlobs.content })
      .from(artifactBundleFiles)
      .innerJoin(
        artifactBundleProjects,
        eq(artifactBundleProjects.bundleId, artifactBundleFiles.bundleId),
      )
      .innerJoin(artifactBundles, eq(artifactBundles.id, artifactBundleFiles.bundleId))
      .innerJoin(artifactBlobs, eq(artifactBlobs.checksum, artifactBundles.checksum))
      .where(
        and(
          eq(artifactBundleProjects.projectId, projectId),
          inArray(artifactBundleFiles.debugId, [...debugIds]),
        ),
      )
      .orderBy(desc(artifactBundles.createdAt))
      .pipe(atDatabase)
    const seen = new Set<string>()
    const bundles: ResolvedBundle[] = []
    for (const row of rows) {
      if (row.debugId === null || seen.has(row.debugId)) continue
      seen.add(row.debugId)
      bundles.push({ debugId: row.debugId, content: row.content })
    }
    return bundles
  }),
  listBundles: Effect.fn("ArtifactStore.listBundles")(function* (request: ListBundlesRequest) {
    const rows = yield* db
      .select({
        ...summaryColumns,
        debugIds: bundleDebugIdsSql,
        cursorAt: msCursorEpoch(artifactBundles.createdAt),
      })
      .from(artifactBundles)
      .innerJoin(artifactBundleProjects, eq(artifactBundleProjects.bundleId, artifactBundles.id))
      .where(
        and(
          eq(artifactBundleProjects.projectId, request.projectId),
          whenSome(request.query, (query) => {
            const pattern = `%${query}%`
            return or(
              sql`${artifactBundles.id}::text = ${query}`,
              sql`${artifactBundles.release} ilike ${pattern}`,
              sql`${artifactBundles.dist} ilike ${pattern}`,
              sql`exists (select 1 from ${artifactBundleFiles} where ${artifactBundleFiles.bundleId} = ${artifactBundles.id} and ${artifactBundleFiles.debugId} ilike ${pattern})`,
            )
          }),
          whenSome(request.cursor, (cursor) =>
            msCursorBefore(
              artifactBundles.createdAt,
              artifactBundles.id,
              cursor.timestamp,
              cursor.id,
            ),
          ),
        ),
      )
      .orderBy(desc(msTruncated(artifactBundles.createdAt)), desc(artifactBundles.id))
      .limit(request.limit + 1)
      .pipe(atDatabase)
    const page = slicePage(rows, request.limit, (last) => ({
      timestamp: last.cursorAt,
      id: last.bundleId,
    }))
    return { bundles: yield* decodeBundleSummaries(page.items), nextCursor: page.nextCursor }
  }),
  bundleDetail: Effect.fn("ArtifactStore.bundleDetail")(function* (
    projectId: ProjectId,
    bundleId: string,
  ) {
    if (!isUuid(bundleId)) return Option.none()
    const [row] = yield* db
      .select({ ...summaryColumns, content: artifactBlobs.content })
      .from(artifactBundles)
      .innerJoin(artifactBundleProjects, eq(artifactBundleProjects.bundleId, artifactBundles.id))
      .innerJoin(artifactBlobs, eq(artifactBlobs.checksum, artifactBundles.checksum))
      .where(and(eq(artifactBundles.id, bundleId), eq(artifactBundleProjects.projectId, projectId)))
      .limit(1)
      .pipe(atDatabase)
    if (row === undefined) return Option.none()
    const summary = yield* decodeSummary(row)
    const entries = Option.match(loadBundle(row.content), {
      onNone: () => [],
      onSome: (bundle) =>
        bundle.entries.map((entry) => ({
          ...entry,
          debugId: Option.getOrNull(entry.debugId),
        })),
    })
    const debugIds = [
      ...new Set(entries.flatMap((entry) => (entry.debugId === null ? [] : [entry.debugId]))),
    ]
    return Option.some({
      summary: { ...summary, debugIds },
      entries,
    } satisfies BundleDetail)
  }),
  deleteBundle: Effect.fn("ArtifactStore.deleteBundle")(function* (
    projectId: ProjectId,
    bundleId: string,
  ) {
    if (!isUuid(bundleId)) return false
    return yield* database
      .transaction(
        Effect.gen(function* () {
          const tx = yield* Db
          const links = yield* tx
            .select({ projectId: artifactBundleProjects.projectId })
            .from(artifactBundleProjects)
            .where(eq(artifactBundleProjects.bundleId, bundleId))
          if (!links.some((link) => link.projectId === projectId)) return false
          if (links.length > 1) {
            yield* tx
              .delete(artifactBundleProjects)
              .where(
                and(
                  eq(artifactBundleProjects.bundleId, bundleId),
                  eq(artifactBundleProjects.projectId, projectId),
                ),
              )
            return true
          }
          const [removed] = yield* tx
            .delete(artifactBundles)
            .where(eq(artifactBundles.id, bundleId))
            .returning({ checksum: artifactBundles.checksum })
          if (removed !== undefined) {
            yield* tx.delete(artifactBlobs).where(
              and(
                eq(artifactBlobs.checksum, removed.checksum),
                notExists(
                  tx
                    .select({ one: sql`1` })
                    .from(artifactBundles)
                    .where(eq(artifactBundles.checksum, removed.checksum)),
                ),
              ),
            )
          }
          return true
        }),
      )
      .pipe(atDatabase)
  }),
  prune: Effect.fn("ArtifactStore.prune")(function* (now: Date) {
    const chunkCutoff = DateTime.toDate(
      DateTime.subtract(DateTime.fromDateUnsafe(now), {
        hours: ARTIFACTS_CHUNK_RETENTION_HOURS,
      }),
    )
    const chunks = yield* deleteInBatches(
      db,
      artifactChunks,
      lt(artifactChunks.createdAt, chunkCutoff),
      1000,
    )
    const bundles = yield* deleteInBatches(
      db,
      artifactBundles,
      lt(artifactBundles.expiresAt, now),
      1000,
    )
    yield* deleteInBatches(
      db,
      artifactBlobs,
      notExists(
        db
          .select({ one: sql`1` })
          .from(artifactBundles)
          .where(eq(artifactBundles.checksum, artifactBlobs.checksum)),
      ),
      1000,
    )
    return { chunks, bundles }
  }),
})
