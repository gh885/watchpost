import { CorruptError, InvalidError } from "@watchpost/failure"
import { Database, Db, atDatabase, atDecode } from "@watchpost/postgres"
import { and, desc, eq, inArray, lt, notInArray, or, sql } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"
import { Digest, SecureRandom } from "effect/crypto"

import { loadBundle, prepareBundle } from "./bundle.ts"
import {
  type AssembleResult,
  ARTIFACTS_CHUNK_RETENTION_HOURS,
  type BundleDetail,
  type BundleEntry,
  type BundleSummary,
  checksumList,
  DebugIdSchema,
  type ListBundlesRequest,
} from "./model.ts"
import { type AssembleRequest, ArtifactStore, type ResolvedBundle } from "./service.ts"
import {
  artifactBlobs,
  artifactBundleFiles,
  artifactBundleProjects,
  artifactBundles,
  artifactChunks,
} from "./tables.ts"

const MILLIS_PER_HOUR = 3_600_000

const MILLIS_PER_DAY = 86_400_000

const invalid = (reason: string) => new InvalidError({ reason })

type SummaryRow = {
  readonly bundleId: string
  readonly release: string | null
  readonly dist: string | null
  readonly fileCount: number
  readonly size: number
  readonly hasDebugIds: boolean
  readonly createdAt: Date
  readonly expiresAt: Date
}

const toSummary = (row: SummaryRow): Omit<BundleSummary, "debugIds"> => ({
  bundleId: row.bundleId,
  release: row.release,
  dist: row.dist,
  fileCount: row.fileCount,
  size: row.size,
  hasDebugIds: row.hasDebugIds,
  dateUploaded: row.createdAt.getTime(),
  expiresAt: row.expiresAt.getTime(),
})

const toBundleSummary =
  (debugIds: ReadonlyMap<string, ReadonlySet<string>>) =>
  (row: SummaryRow): BundleSummary => ({
    ...toSummary(row),
    debugIds: [...(debugIds.get(row.bundleId) ?? [])],
  })

const matchingBundles = (query: string) =>
  sql`exists (
    select 1 from ${artifactBundleFiles}
    where ${artifactBundleFiles.bundleId} = ${artifactBundles.id}
      and ${artifactBundleFiles.debugId} ilike ${`%${query}%`}
  )`

const pending = (missing: readonly string[]): AssembleResult => ({
  state: "not_found",
  missingChunks: checksumList(missing),
})

const concatChunks = (parts: readonly Uint8Array[]): Uint8Array => {
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const joined = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    joined.set(part, offset)
    offset += part.length
  }
  return joined
}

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
          .where(
            and(
              eq(artifactChunks.organizationId, organizationId),
              inArray(artifactChunks.checksum, [...checksums]),
            ),
          )
          .pipe(atDatabase)
        const present = new Set(found.map((row) => row.checksum))
        return checksums.filter((checksum) => !present.has(checksum))
      })

      const existingBundle = Effect.fn("ArtifactStore.existingBundle")(function* (
        organizationId: AssembleRequest["organizationId"],
        checksum: string,
      ) {
        const rows = yield* db
          .select({ id: artifactBundles.id })
          .from(artifactBundles)
          .where(
            and(
              eq(artifactBundles.organizationId, organizationId),
              eq(artifactBundles.checksum, checksum),
            ),
          )
          .limit(1)
          .pipe(atDatabase)
        return rows[0]
      })

      const assemble = Effect.fn("ArtifactStore.assemble")(function* (request: AssembleRequest) {
        const missing = yield* missingChunks(request.organizationId, request.chunks)
        if (missing.length > 0) return pending(missing)
        if ((yield* existingBundle(request.organizationId, request.checksum)) !== undefined)
          return { state: "ok", missingChunks: [] } satisfies AssembleResult
        if (request.chunks.length === 0) return pending([])

        const rows = yield* db
          .select({ checksum: artifactChunks.checksum, content: artifactChunks.content })
          .from(artifactChunks)
          .where(
            and(
              eq(artifactChunks.organizationId, request.organizationId),
              inArray(artifactChunks.checksum, [...request.chunks]),
            ),
          )
          .pipe(atDatabase)
        const contents = new Map(rows.map((row) => [row.checksum, row.content]))
        const ordered = request.chunks.map((checksum) => contents.get(checksum))
        if (ordered.some((part) => part === undefined)) return pending([])

        const zip = concatChunks(ordered.filter((part) => part !== undefined))
        const actual = yield* digest.digestHex(Digest.sha1, zip).pipe(atDecode)
        if (actual !== request.checksum)
          return yield* invalid("chunk 拼接后的校验和与 checksum 不一致")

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
              yield* tx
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
              const stored = yield* tx
                .select({ id: artifactBundles.id })
                .from(artifactBundles)
                .where(
                  and(
                    eq(artifactBundles.organizationId, request.organizationId),
                    eq(artifactBundles.checksum, prepared.checksum),
                  ),
                )
                .limit(1)
              const bundleId = stored[0]?.id
              if (bundleId === undefined)
                return yield* new CorruptError({ reason: "产物写入后读取为空" })
              if (bundleId !== id) return false
              yield* tx.insert(artifactBundleFiles).values(
                prepared.files.map((file) => ({
                  bundleId,
                  organizationId: request.organizationId,
                  path: file.path,
                  url: file.url,
                  type: file.type,
                  debugId: file.debugId,
                })),
              )
              yield* tx
                .insert(artifactBundleProjects)
                .values(request.projectIds.map((projectId) => ({ bundleId, projectId })))
                .onConflictDoNothing()
              yield* tx
                .delete(artifactChunks)
                .where(
                  and(
                    eq(artifactChunks.organizationId, request.organizationId),
                    inArray(artifactChunks.checksum, [...request.chunks]),
                  ),
                )
              return true
            }),
          )
          .pipe(atDatabase)
        return { state: created ? "created" : "ok", missingChunks: [] } satisfies AssembleResult
      })

      const prune = Effect.fn("ArtifactStore.prune")(function* (now: Date) {
        const chunkBefore = new Date(
          now.getTime() - ARTIFACTS_CHUNK_RETENTION_HOURS * MILLIS_PER_HOUR,
        )
        const removedChunks = yield* db
          .delete(artifactChunks)
          .where(lt(artifactChunks.createdAt, chunkBefore))
          .returning({ checksum: artifactChunks.checksum })
          .pipe(atDatabase)
        const removedBundles = yield* db
          .delete(artifactBundles)
          .where(lt(artifactBundles.expiresAt, now))
          .returning({ checksum: artifactBundles.checksum })
          .pipe(atDatabase)
        const checksums = removedBundles.map((bundle) => bundle.checksum)
        if (checksums.length > 0) {
          const used = yield* db
            .select({ checksum: artifactBundles.checksum })
            .from(artifactBundles)
            .where(inArray(artifactBundles.checksum, checksums))
            .pipe(atDatabase)
          const retained = used.map((row) => row.checksum)
          yield* db
            .delete(artifactBlobs)
            .where(
              retained.length === 0
                ? inArray(artifactBlobs.checksum, checksums)
                : and(
                    inArray(artifactBlobs.checksum, checksums),
                    notInArray(artifactBlobs.checksum, retained),
                  ),
            )
            .pipe(atDatabase)
        }
        return { chunks: removedChunks.length, bundles: removedBundles.length }
      })

      const bundlesForDebugIds = Effect.fn("ArtifactStore.bundlesForDebugIds")(function* (
        projectId: string,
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
      })

      const summaryColumns = {
        bundleId: artifactBundles.id,
        release: artifactBundles.release,
        dist: artifactBundles.dist,
        fileCount: artifactBundles.artifactCount,
        size: artifactBundles.size,
        hasDebugIds: artifactBundles.hasDebugIds,
        createdAt: artifactBundles.createdAt,
        expiresAt: artifactBundles.expiresAt,
      }

      const listBundles = Effect.fn("ArtifactStore.listBundles")(function* (
        request: ListBundlesRequest,
      ) {
        const filter = Option.match(request.query, {
          onNone: () => undefined,
          onSome: (query) => {
            const pattern = `%${query}%`
            return or(
              sql`${artifactBundles.id}::text = ${query}`,
              sql`${artifactBundles.release} ilike ${pattern}`,
              sql`${artifactBundles.dist} ilike ${pattern}`,
              matchingBundles(query),
            )
          },
        })
        const cursor = Option.match(request.cursor, {
          onNone: () => undefined,
          onSome: (value) =>
            sql`(${artifactBundles.createdAt}, ${artifactBundles.id}) < (${new Date(value.timestamp)}, ${value.id}::uuid)`,
        })
        const rows = yield* db
          .select(summaryColumns)
          .from(artifactBundles)
          .innerJoin(
            artifactBundleProjects,
            eq(artifactBundleProjects.bundleId, artifactBundles.id),
          )
          .where(and(eq(artifactBundleProjects.projectId, request.projectId), filter, cursor))
          .orderBy(desc(artifactBundles.createdAt), desc(artifactBundles.id))
          .limit(request.limit + 1)
          .pipe(atDatabase)
        const selected = rows.slice(0, request.limit)
        const last = selected.at(-1)
        const debugIds =
          selected.length === 0
            ? []
            : yield* db
                .select({
                  bundleId: artifactBundleFiles.bundleId,
                  debugId: artifactBundleFiles.debugId,
                })
                .from(artifactBundleFiles)
                .where(
                  inArray(
                    artifactBundleFiles.bundleId,
                    selected.map((row) => row.bundleId),
                  ),
                )
                .pipe(atDatabase)
        const byBundle = new Map<string, Set<string>>()
        for (const row of debugIds) {
          if (row.debugId === null) continue
          const list = byBundle.get(row.bundleId) ?? new Set<string>()
          list.add(row.debugId)
          byBundle.set(row.bundleId, list)
        }
        return {
          bundles: selected.map(toBundleSummary(byBundle)),
          nextCursor:
            rows.length > request.limit && last !== undefined
              ? Option.some({ timestamp: last.createdAt.getTime(), id: last.bundleId })
              : Option.none(),
        }
      })

      const bundleDetail = Effect.fn("ArtifactStore.bundleDetail")(function* (
        projectId: string,
        bundleId: string,
      ) {
        if (!Schema.is(Schema.String.check(Schema.isUUID()))(bundleId)) return Option.none()
        const rows = yield* db
          .select({ ...summaryColumns, content: artifactBlobs.content })
          .from(artifactBundles)
          .innerJoin(
            artifactBundleProjects,
            eq(artifactBundleProjects.bundleId, artifactBundles.id),
          )
          .innerJoin(artifactBlobs, eq(artifactBlobs.checksum, artifactBundles.checksum))
          .where(
            and(eq(artifactBundles.id, bundleId), eq(artifactBundleProjects.projectId, projectId)),
          )
          .limit(1)
          .pipe(atDatabase)
        const row = rows[0]
        if (row === undefined) return Option.none()
        const entries: readonly BundleEntry[] = Option.match(loadBundle(row.content), {
          onNone: () => [],
          onSome: (bundle) =>
            bundle.entries.map((entry) => ({
              path: entry.path,
              url: entry.url,
              type: entry.type,
              debugId: Option.getOrNull(
                Option.flatMap(entry.debugId, (value) => Schema.decodeOption(DebugIdSchema)(value)),
              ),
              size: entry.size,
            })),
        })
        const debugIds = entries.flatMap((entry) => (entry.debugId === null ? [] : [entry.debugId]))
        return Option.some({
          summary: { ...toSummary(row), debugIds: [...new Set(debugIds)] },
          entries,
        } satisfies BundleDetail)
      })

      const deleteBundle = Effect.fn("ArtifactStore.deleteBundle")(function* (
        projectId: string,
        bundleId: string,
      ) {
        if (!Schema.is(Schema.String.check(Schema.isUUID()))(bundleId)) return false
        const links = yield* db
          .select({ projectId: artifactBundleProjects.projectId })
          .from(artifactBundleProjects)
          .where(eq(artifactBundleProjects.bundleId, bundleId))
          .pipe(atDatabase)
        if (!links.some((link) => link.projectId === projectId)) return false
        const shared = links.length > 1
        yield* (
          shared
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
      })

      return ArtifactStore.of({
        missingChunks,
        saveChunks: Effect.fn("ArtifactStore.saveChunks")(function* (organizationId, chunks) {
          if (chunks.length === 0) return 0
          const rows = yield* db
            .insert(artifactChunks)
            .values(
              chunks.map((chunk) => ({
                organizationId,
                checksum: chunk.checksum,
                size: chunk.content.length,
                content: chunk.content,
              })),
            )
            .onConflictDoNothing()
            .returning({ checksum: artifactChunks.checksum })
            .pipe(atDatabase)
          return rows.length
        }),
        assemble,
        bundlesForDebugIds,
        listBundles,
        bundleDetail,
        deleteBundle,
        prune,
      })
    }),
  )
