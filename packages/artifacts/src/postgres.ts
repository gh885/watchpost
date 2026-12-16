import { InvalidError } from "@watchpost/failure"
import {
  Database,
  Db,
  atDatabase,
  atDecode,
  epochMillis,
  slicePage,
  whenSome,
} from "@watchpost/postgres"
import { and, desc, eq, inArray, lt, notExists, or, sql } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"
import { Digest, SecureRandom } from "effect/crypto"

import { loadBundle, prepareBundle } from "./bundle.ts"
import {
  ARTIFACTS_CHUNK_RETENTION_HOURS,
  checksumList,
  type AssembleResult,
  type BundleDetail,
  type BundleEntry,
} from "./model.ts"
import { ArtifactStore, type AssembleRequest, type ResolvedBundle } from "./service.ts"
import {
  artifactBlobs,
  artifactBundleFiles,
  artifactBundleProjects,
  artifactBundles,
  artifactChunks,
} from "./tables.ts"

const MILLIS_PER_HOUR = 3_600_000
const MILLIS_PER_DAY = 86_400_000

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

const BundleSummaryRowSchema = Schema.Struct({
  ...SummaryBaseSchema.fields,
  debugIds: Schema.Array(Schema.String),
})

const decodeSummary = Schema.decodeUnknownEffect(SummaryBaseSchema)
const decodeBundleSummaries = Schema.decodeUnknownEffect(Schema.Array(BundleSummaryRowSchema))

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

const chunkScope = (organizationId: string, checksums: readonly string[]) =>
  and(
    eq(artifactChunks.organizationId, organizationId),
    inArray(artifactChunks.checksum, [...checksums]),
  )

const pending = (missing: readonly string[]): AssembleResult => ({
  state: "not_found",
  missingChunks: checksumList(missing),
})

export const artifactStoreLayer = (options: { readonly retentionDays: number }) =>
  Layer.effect(
    ArtifactStore,
    Effect.gen(function* () {
      const db = yield* Db
      const database = yield* Database
      const digest = yield* Digest.Digest
      const random = yield* SecureRandom.SecureRandom
      const retentionMillis = options.retentionDays * MILLIS_PER_DAY

      const missingChunks = Effect.fn("ArtifactStore.missingChunks")(function* (
        organizationId: AssembleRequest["organizationId"],
        checksums: readonly string[],
      ) {
        if (checksums.length === 0) return []
        const found = yield* db
          .select({ checksum: artifactChunks.checksum })
          .from(artifactChunks)
          .where(chunkScope(organizationId, checksums))
          .pipe(atDatabase)
        const present = new Set(found.map((row) => row.checksum))
        return checksums.filter((checksum) => !present.has(checksum))
      })

      return ArtifactStore.of({
        missingChunks,
        saveChunks: Effect.fn("ArtifactStore.saveChunks")(function* (organizationId, chunks) {
          if (chunks.length === 0) return 0
          const result = yield* db
            .insert(artifactChunks)
            .values(
              chunks.map((chunk) => ({
                organizationId,
                checksum: chunk.checksum,
                size: chunk.content.length,
                content: Buffer.from(chunk.content),
              })),
            )
            .onConflictDoNothing()
            .pipe(atDatabase)
          return result.rowCount ?? 0
        }),
        assemble: Effect.fn("ArtifactStore.assemble")(function* (request) {
          const missing = yield* missingChunks(request.organizationId, request.chunks)
          if (missing.length > 0) return pending(missing)
          const existing = yield* db
            .select({ id: artifactBundles.id })
            .from(artifactBundles)
            .where(
              and(
                eq(artifactBundles.organizationId, request.organizationId),
                eq(artifactBundles.checksum, request.checksum),
              ),
            )
            .limit(1)
            .pipe(atDatabase)
          if (existing.length > 0)
            return { state: "ok", missingChunks: [] } satisfies AssembleResult
          if (request.chunks.length === 0) return pending([])

          const rows = yield* db
            .select({ checksum: artifactChunks.checksum, content: artifactChunks.content })
            .from(artifactChunks)
            .where(chunkScope(request.organizationId, request.chunks))
            .pipe(atDatabase)
          const contents = new Map(rows.map((row) => [row.checksum, row.content]))
          const ordered = request.chunks.flatMap((checksum) => {
            const part = contents.get(checksum)
            return part === undefined ? [] : [part]
          })
          if (ordered.length !== request.chunks.length) return pending([])

          const zip = Buffer.concat(ordered)
          const actual = yield* digest.digestHex(Digest.sha1, new Uint8Array(zip)).pipe(atDecode)
          if (actual !== request.checksum)
            return yield* new InvalidError({ reason: "chunk 拼接后的校验和与 checksum 不一致" })

          const prepared = yield* prepareBundle(zip, request.checksum)
          const created = yield* database
            .transaction(
              Effect.gen(function* () {
                const tx = yield* Db
                const id = yield* random.uuidV4()
                yield* tx
                  .insert(artifactBlobs)
                  .values({ checksum: prepared.checksum, size: zip.length, content: zip })
                  .onConflictDoNothing()
                const inserted = yield* tx
                  .insert(artifactBundles)
                  .values({
                    id,
                    organizationId: request.organizationId,
                    checksum: prepared.checksum,
                    release: Option.getOrNull(request.release),
                    dist: Option.getOrNull(request.dist),
                    size: prepared.size,
                    artifactCount: prepared.artifactCount,
                    hasDebugIds: prepared.hasDebugIds,
                    expiresAt: new Date(Date.now() + retentionMillis),
                  })
                  .onConflictDoNothing()
                  .returning({ id: artifactBundles.id })
                if (inserted.length === 0) return false
                yield* tx.insert(artifactBundleFiles).values(
                  prepared.files.map((file) => ({
                    bundleId: id,
                    organizationId: request.organizationId,
                    path: file.path,
                    url: file.url,
                    type: file.type,
                    debugId: file.debugId,
                  })),
                )
                yield* tx
                  .insert(artifactBundleProjects)
                  .values(request.projectIds.map((projectId) => ({ bundleId: id, projectId })))
                  .onConflictDoNothing()
                yield* tx
                  .delete(artifactChunks)
                  .where(chunkScope(request.organizationId, request.chunks))
                return true
              }),
            )
            .pipe(atDatabase)
          return { state: created ? "created" : "ok", missingChunks: [] } satisfies AssembleResult
        }),
        bundlesForDebugIds: Effect.fn("ArtifactStore.bundlesForDebugIds")(
          function* (projectId, debugIds) {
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
          },
        ),
        listBundles: Effect.fn("ArtifactStore.listBundles")(function* (request) {
          const filter = whenSome(request.query, (query) => {
            const pattern = `%${query}%`
            return or(
              sql`${artifactBundles.id}::text = ${query}`,
              sql`${artifactBundles.release} ilike ${pattern}`,
              sql`${artifactBundles.dist} ilike ${pattern}`,
              sql`exists (select 1 from ${artifactBundleFiles} where ${artifactBundleFiles.bundleId} = ${artifactBundles.id} and ${artifactBundleFiles.debugId} ilike ${pattern})`,
            )
          })
          const cursor = whenSome(
            request.cursor,
            (value) =>
              sql`(${artifactBundles.createdAt}, ${artifactBundles.id}) < (${new Date(value.timestamp)}, ${value.id}::uuid)`,
          )
          const rows = yield* db
            .select({ ...summaryColumns, debugIds: bundleDebugIdsSql })
            .from(artifactBundles)
            .innerJoin(
              artifactBundleProjects,
              eq(artifactBundleProjects.bundleId, artifactBundles.id),
            )
            .where(and(eq(artifactBundleProjects.projectId, request.projectId), filter, cursor))
            .orderBy(desc(artifactBundles.createdAt), desc(artifactBundles.id))
            .limit(request.limit + 1)
            .pipe(atDatabase)
          const page = slicePage(rows, request.limit, (last) => ({
            timestamp: last.dateUploaded.getTime(),
            id: last.bundleId,
          }))
          return {
            bundles: yield* decodeBundleSummaries(page.items).pipe(atDecode),
            nextCursor: page.nextCursor,
          }
        }),
        bundleDetail: Effect.fn("ArtifactStore.bundleDetail")(function* (projectId, bundleId) {
          if (!isUuid(bundleId)) return Option.none()
          const [row] = yield* db
            .select({ ...summaryColumns, content: artifactBlobs.content })
            .from(artifactBundles)
            .innerJoin(
              artifactBundleProjects,
              eq(artifactBundleProjects.bundleId, artifactBundles.id),
            )
            .innerJoin(artifactBlobs, eq(artifactBlobs.checksum, artifactBundles.checksum))
            .where(
              and(
                eq(artifactBundles.id, bundleId),
                eq(artifactBundleProjects.projectId, projectId),
              ),
            )
            .limit(1)
            .pipe(atDatabase)
          if (row === undefined) return Option.none()
          const summary = yield* decodeSummary(row).pipe(atDecode)
          const entries: readonly BundleEntry[] = Option.match(loadBundle(row.content), {
            onNone: () => [],
            onSome: (bundle) =>
              bundle.entries.map((entry) => ({
                path: entry.path,
                url: entry.url,
                type: entry.type,
                debugId: Option.getOrNull(entry.debugId),
                size: entry.size,
              })),
          })
          const debugIds = entries.flatMap((entry) =>
            entry.debugId === null ? [] : [entry.debugId],
          )
          return Option.some({
            summary: { ...summary, debugIds: [...new Set(debugIds)] },
            entries,
          } satisfies BundleDetail)
        }),
        deleteBundle: Effect.fn("ArtifactStore.deleteBundle")(function* (projectId, bundleId) {
          if (!isUuid(bundleId)) return false
          const links = yield* db
            .select({ projectId: artifactBundleProjects.projectId })
            .from(artifactBundleProjects)
            .where(eq(artifactBundleProjects.bundleId, bundleId))
            .pipe(atDatabase)
          if (!links.some((link) => link.projectId === projectId)) return false
          yield* (
            links.length > 1
              ? db
                  .delete(artifactBundleProjects)
                  .where(
                    and(
                      eq(artifactBundleProjects.bundleId, bundleId),
                      eq(artifactBundleProjects.projectId, projectId),
                    ),
                  )
              : db.delete(artifactBundles).where(eq(artifactBundles.id, bundleId))
          ).pipe(atDatabase)
          return true
        }),
        prune: Effect.fn("ArtifactStore.prune")(function* (now) {
          const chunkBefore = new Date(
            now.getTime() - ARTIFACTS_CHUNK_RETENTION_HOURS * MILLIS_PER_HOUR,
          )
          const removedChunks = yield* db
            .delete(artifactChunks)
            .where(lt(artifactChunks.createdAt, chunkBefore))
            .pipe(atDatabase)
          const removedBundles = yield* db
            .delete(artifactBundles)
            .where(lt(artifactBundles.expiresAt, now))
            .returning({ checksum: artifactBundles.checksum })
            .pipe(atDatabase)
          const checksums = removedBundles.map((bundle) => bundle.checksum)
          if (checksums.length > 0) {
            yield* db
              .delete(artifactBlobs)
              .where(
                and(
                  inArray(artifactBlobs.checksum, checksums),
                  notExists(
                    db
                      .select({ one: sql`1` })
                      .from(artifactBundles)
                      .where(eq(artifactBundles.checksum, artifactBlobs.checksum)),
                  ),
                ),
              )
              .pipe(atDatabase)
          }
          return { chunks: removedChunks.rowCount ?? 0, bundles: removedBundles.length }
        }),
      })
    }),
  )
