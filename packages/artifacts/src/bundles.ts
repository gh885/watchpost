import {
  Database,
  Db,
  TxDb,
  atDatabase,
  containsPattern,
  decodeCursorPage,
  decodeRow,
  decodeRows,
  deleteInBatches,
  epochMillis,
  msCursorBefore,
  msCursorEpoch,
  msOrderDesc,
  whenSome,
} from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { and, desc, eq, inArray, lt, notExists, or, sql } from "drizzle-orm"
import { createSelectSchema } from "drizzle-orm/effect-schema"
import { DateTime, Effect, Option, Schema } from "effect"

import type { ResolvedBundle } from "./artifact-store.ts"
import { loadBundle } from "./bundle.ts"
import {
  ARTIFACTS_CHUNK_RETENTION_HOURS,
  type ArtifactBundleDetail,
  type ListBundlesRequest,
} from "./model.ts"
import {
  artifactBlobs,
  artifactBundleFiles,
  artifactBundleProjects,
  artifactBundles,
  artifactChunks,
} from "./schema.ts"

const isUuid = Schema.is(Schema.String.check(Schema.isUUID()))

const artifactBundleRow = createSelectSchema(artifactBundles, {
  release: Schema.OptionFromNullOr(Schema.String),
  dist: Schema.OptionFromNullOr(Schema.String),
  createdAt: epochMillis,
  expiresAt: epochMillis,
})

const BundleRowSchema = Schema.Struct({
  bundleId: artifactBundleRow.fields.id,
  release: artifactBundleRow.fields.release,
  dist: artifactBundleRow.fields.dist,
  fileCount: artifactBundleRow.fields.artifactCount,
  size: artifactBundleRow.fields.size,
  hasDebugIds: artifactBundleRow.fields.hasDebugIds,
  debugIds: Schema.Array(Schema.String),
  dateUploaded: artifactBundleRow.fields.createdAt,
  expiresAt: artifactBundleRow.fields.expiresAt,
})

const decodeBundleRow = decodeRow(BundleRowSchema)
const decodeBundleRows = decodeRows(BundleRowSchema)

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

export const bundleOps = {
  bundlesForDebugIds: Effect.fn("ArtifactStore.bundlesForDebugIds")(function* (
    projectId: ProjectId,
    debugIds: readonly string[],
  ) {
    if (debugIds.length === 0) return []
    const db = yield* Db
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
    const db = yield* Db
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
            const pattern = containsPattern(query)
            return or(
              sql`${artifactBundles.id}::text = ${query}`,
              sql`${artifactBundles.release} ilike ${pattern} escape '\\'`,
              sql`${artifactBundles.dist} ilike ${pattern} escape '\\'`,
              sql`exists (select 1 from ${artifactBundleFiles} where ${artifactBundleFiles.bundleId} = ${artifactBundles.id} and ${artifactBundleFiles.debugId} ilike ${pattern} escape '\\')`,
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
      .orderBy(...msOrderDesc(artifactBundles.createdAt, artifactBundles.id))
      .limit(request.limit + 1)
      .pipe(atDatabase)
    return yield* decodeCursorPage(rows, request.limit, decodeBundleRows, (last) => ({
      timestamp: last.cursorAt,
      id: last.bundleId,
    }))
  }),
  bundleDetail: Effect.fn("ArtifactStore.bundleDetail")(function* (
    projectId: ProjectId,
    bundleId: string,
  ) {
    if (!isUuid(bundleId)) return Option.none()
    const db = yield* Db
    const [row] = yield* db
      .select({ ...summaryColumns, content: artifactBlobs.content })
      .from(artifactBundles)
      .innerJoin(artifactBundleProjects, eq(artifactBundleProjects.bundleId, artifactBundles.id))
      .innerJoin(artifactBlobs, eq(artifactBlobs.checksum, artifactBundles.checksum))
      .where(and(eq(artifactBundles.id, bundleId), eq(artifactBundleProjects.projectId, projectId)))
      .limit(1)
      .pipe(atDatabase)
    if (row === undefined) return Option.none()
    const files = Option.match(loadBundle(row.content), {
      onNone: () => [],
      onSome: (bundle) => [...bundle.entries],
    })
    const debugIds = [
      ...new Set(
        files.flatMap((entry) => (Option.isSome(entry.debugId) ? [entry.debugId.value] : [])),
      ),
    ]
    const bundle = yield* decodeBundleRow({ ...row, debugIds })
    return Option.some({
      bundle,
      files,
    } satisfies ArtifactBundleDetail)
  }),
  deleteBundle: Effect.fn("ArtifactStore.deleteBundle")(function* (
    projectId: ProjectId,
    bundleId: string,
  ) {
    if (!isUuid(bundleId)) return false
    const database = yield* Database
    return yield* database.transaction(
      Effect.gen(function* () {
        const tx = yield* TxDb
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
  }),
  prune: Effect.fn("ArtifactStore.prune")(function* (now: Date) {
    const db = yield* Db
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
}
