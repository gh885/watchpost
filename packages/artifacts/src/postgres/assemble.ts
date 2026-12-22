import { InvalidError, TooLargeError } from "@watchpost/failure"
import { type Database, Db, type Queryable, atDatabase, atDecode } from "@watchpost/postgres"
import type { OrganizationId } from "@watchpost/projects"
import { and, eq, inArray } from "drizzle-orm"
import { DateTime, Effect, Option } from "effect"
import { Digest, type SecureRandom } from "effect/crypto"

import { prepareBundle } from "../bundle.ts"
import {
  ARTIFACTS_MAX_BUNDLE_BYTES,
  checksumList,
  type AssembleResult,
  type Checksum,
} from "../model.ts"
import type { AssembleRequest, StoredChunk } from "../service.ts"
import {
  artifactBlobs,
  artifactBundleFiles,
  artifactBundleProjects,
  artifactBundles,
  artifactChunks,
} from "../tables.ts"

const chunkScope = (organizationId: string, checksums: readonly string[]) =>
  and(
    eq(artifactChunks.organizationId, organizationId),
    inArray(artifactChunks.checksum, [...checksums]),
  )

const pending = (missing: readonly string[]): AssembleResult => ({
  state: "not_found",
  missingChunks: checksumList(missing),
})

type ConcatResult =
  | { readonly ok: true; readonly buffer: Buffer }
  | { readonly ok: false; readonly reason: "missing" | "too_large" }

const concatChunks = (
  checksums: readonly Checksum[],
  contents: ReadonlyMap<string, Buffer>,
): ConcatResult => {
  const ordered: Buffer[] = []
  let totalBytes = 0
  for (const checksum of checksums) {
    const part = contents.get(checksum)
    if (part === undefined) continue
    totalBytes += part.length
    if (totalBytes > ARTIFACTS_MAX_BUNDLE_BYTES) {
      return { ok: false, reason: "too_large" }
    }
    ordered.push(part)
  }
  if (ordered.length !== checksums.length) return { ok: false, reason: "missing" }
  return { ok: true, buffer: Buffer.concat(ordered) }
}

const verifyZipChecksum = Effect.fnUntraced(function* (
  digest: Digest.Digest["Service"],
  zip: Buffer,
  expected: Checksum,
) {
  const actual = yield* digest.digestHex(Digest.sha1, new Uint8Array(zip)).pipe(atDecode)
  if (actual !== expected) {
    return yield* new InvalidError({ reason: "chunk 拼接后的校验和与 checksum 不一致" })
  }
  return undefined
})

export type AssembleDeps = {
  readonly db: Queryable
  readonly database: Database["Service"]
  readonly digest: Digest.Digest["Service"]
  readonly random: SecureRandom.SecureRandom["Service"]
  readonly retentionDays: number
}

export const makeAssembleOps = ({ db, database, digest, random, retentionDays }: AssembleDeps) => {
  const missingChunks = Effect.fn("ArtifactStore.missingChunks")(function* (
    organizationId: OrganizationId,
    checksums: readonly Checksum[],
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

  const saveChunks = Effect.fn("ArtifactStore.saveChunks")(function* (
    organizationId: OrganizationId,
    chunks: readonly StoredChunk[],
  ) {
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
  })

  const assemble = Effect.fn("ArtifactStore.assemble")(function* (request: AssembleRequest) {
    const missing = yield* missingChunks(request.organizationId, request.chunks)
    if (missing.length > 0) return pending(missing)
    const [existing] = yield* db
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
    if (existing !== undefined) {
      if (request.projectIds.length > 0) {
        yield* db
          .insert(artifactBundleProjects)
          .values(request.projectIds.map((projectId) => ({ bundleId: existing.id, projectId })))
          .onConflictDoNothing()
          .pipe(atDatabase)
      }
      return { state: "ok" as const, missingChunks: [] as readonly Checksum[] }
    }
    if (request.chunks.length === 0) return pending([])

    const rows = yield* db
      .select({ checksum: artifactChunks.checksum, content: artifactChunks.content })
      .from(artifactChunks)
      .where(chunkScope(request.organizationId, request.chunks))
      .pipe(atDatabase)
    const assembled = concatChunks(
      request.chunks,
      new Map(rows.map((row) => [row.checksum, row.content])),
    )
    if (!assembled.ok) {
      if (assembled.reason === "too_large") {
        return yield* new TooLargeError({
          reason: `产物压缩包超过 ${ARTIFACTS_MAX_BUNDLE_BYTES} 字节上限`,
        })
      }
      return pending([])
    }

    const zip = assembled.buffer
    yield* verifyZipChecksum(digest, zip, request.checksum)

    const prepared = yield* prepareBundle(zip, request.checksum)
    const created = yield* database
      .transaction(
        Effect.gen(function* () {
          const tx = yield* Db
          const id = yield* random.uuidV4()
          const now = yield* DateTime.now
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
              expiresAt: DateTime.toDate(DateTime.add(now, { days: retentionDays })),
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
          yield* tx.delete(artifactChunks).where(chunkScope(request.organizationId, request.chunks))
          return true
        }),
      )
      .pipe(atDatabase)
    return {
      state: created ? ("created" as const) : ("ok" as const),
      missingChunks: [] as readonly Checksum[],
    }
  })

  return { missingChunks, saveChunks, assemble }
}
