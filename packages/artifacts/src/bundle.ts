import { InvalidError, TooLargeError } from "@watchpost/failure"
import { Effect, Option, Result, Schema } from "effect"

import {
  ARTIFACTS_MAX_ARTIFACTS,
  ARTIFACTS_MAX_FILE_BYTES,
  ARTIFACTS_MAX_UNCOMPRESSED_BYTES,
  type ArtifactBundleFile,
  type BundleManifest,
  BundleManifestSchema,
  type Checksum,
  type DebugId,
  DebugIdSchema,
  type PreparedBundle,
} from "./model.ts"
import { openZip, type ZipEntry } from "./zip.ts"

const MANIFEST_PATH = "manifest.json"
const ManifestJsonSchema = Schema.fromJsonString(BundleManifestSchema)
const decodeManifest = Schema.decodeEffect(ManifestJsonSchema)
const decodeManifestOption = Schema.decodeOption(ManifestJsonSchema)
const decodeDebugId = Schema.decodeOption(DebugIdSchema)
const utf8 = new TextDecoder("utf-8")

const debugIdOf = (headers: Readonly<Record<string, string>>): Option.Option<DebugId> => {
  const raw = Object.entries(headers).find(([key]) => key.toLowerCase() === "debug-id")?.[1]
  return Option.flatMap(Option.fromUndefinedOr(raw), (value) => decodeDebugId(value.toLowerCase()))
}

type IndexedFile = Omit<ArtifactBundleFile, "debugId"> & {
  readonly debugId: Option.Option<DebugId>
}

const indexManifestFiles = (manifest: BundleManifest, byPath: ReadonlyMap<string, ZipEntry>) => {
  const files: IndexedFile[] = []
  for (const [path, info] of Object.entries(manifest.files)) {
    const entry = byPath.get(path)
    if (entry === undefined) continue
    files.push({
      path,
      url: info.url,
      type: info.type,
      debugId: debugIdOf(info.headers),
      size: entry.uncompressedSize,
    })
  }
  return files
}

export const prepareBundle = (zip: Uint8Array, checksum: Checksum) =>
  Effect.gen(function* () {
    const archiveResult = openZip(zip)
    if (Result.isFailure(archiveResult))
      return yield* new InvalidError({ reason: "产物不是有效的 zip" })
    const archive = archiveResult.success
    if (archive.entries.length === 0)
      return yield* new InvalidError({ reason: "产物不是有效的 zip" })
    if (archive.entries.length > ARTIFACTS_MAX_ARTIFACTS) {
      return yield* new TooLargeError({ reason: `产物条目超过 ${ARTIFACTS_MAX_ARTIFACTS} 个` })
    }
    let uncompressed = 0
    for (const entry of archive.entries) {
      if (entry.uncompressedSize > ARTIFACTS_MAX_FILE_BYTES) {
        return yield* new TooLargeError({
          reason: `产物内文件超过 ${ARTIFACTS_MAX_FILE_BYTES} 字节: ${entry.path}`,
        })
      }
      uncompressed += entry.uncompressedSize
    }
    if (uncompressed > ARTIFACTS_MAX_UNCOMPRESSED_BYTES) {
      return yield* new TooLargeError({
        reason: `产物解压后超过 ${ARTIFACTS_MAX_UNCOMPRESSED_BYTES} 字节`,
      })
    }

    const byPath = new Map(archive.entries.map((entry) => [entry.path, entry]))
    if (!byPath.has(MANIFEST_PATH))
      return yield* new InvalidError({ reason: "产物缺少 manifest.json" })
    const contentResult = archive.read(MANIFEST_PATH)
    if (Result.isFailure(contentResult))
      return yield* new InvalidError({ reason: "manifest.json 无法解压" })
    const manifest = yield* decodeManifest(utf8.decode(contentResult.success)).pipe(
      Effect.mapError(() => new InvalidError({ reason: "manifest.json 不符合产物清单格式" })),
    )

    const files = indexManifestFiles(manifest, byPath).map(({ path, url, type, debugId }) => ({
      path,
      url,
      type,
      debugId: Option.getOrNull(debugId),
    }))
    if (files.length === 0) return yield* new InvalidError({ reason: "产物清单没有可索引的文件" })

    return {
      checksum,
      size: zip.length,
      artifactCount: files.length,
      hasDebugIds: files.some((file) => file.debugId !== null),
      files,
    } satisfies PreparedBundle
  })

export type LoadedBundle = {
  readonly entries: readonly IndexedFile[]
  readonly read: (path: string) => Option.Option<Uint8Array>
}

export const loadBundle = (zip: Uint8Array): Option.Option<LoadedBundle> => {
  const archiveResult = openZip(zip)
  if (Result.isFailure(archiveResult)) return Option.none()
  const archive = archiveResult.success
  const byPath = new Map(archive.entries.map((entry) => [entry.path, entry]))
  const content = archive.read(MANIFEST_PATH)
  if (Result.isFailure(content)) return Option.none()
  return Option.map(decodeManifestOption(utf8.decode(content.success)), (manifest) => ({
    entries: indexManifestFiles(manifest, byPath),
    read: (path) => Result.getSuccess(archive.read(path)),
  }))
}
