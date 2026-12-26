import { InvalidError, TooLargeError } from "@watchpost/failure"
import { Effect, Option, Result, Schema } from "effect"

import {
  ARTIFACTS_MAX_ARTIFACTS,
  ARTIFACTS_MAX_FILE_BYTES,
  ARTIFACTS_MAX_UNCOMPRESSED_BYTES,
  type BundleManifest,
  BundleManifestSchema,
  type Checksum,
  type DebugId,
  DebugIdSchema,
  type PreparedBundle,
  type SourceFileType,
} from "./model.ts"
import { readZipEntries, readZipFile, type ZipEntry } from "./zip.ts"

const MANIFEST_PATH = "manifest.json"
const ManifestJsonSchema = Schema.fromJsonString(BundleManifestSchema)
const decodeManifest = Schema.decodeEffect(ManifestJsonSchema)
const decodeManifestOption = Schema.decodeOption(ManifestJsonSchema)
const decodeDebugId = Schema.decodeOption(DebugIdSchema)
const utf8 = new TextDecoder("utf-8")

const invalid = (reason: string) => new InvalidError({ reason })
const tooLarge = (reason: string) => new TooLargeError({ reason })

const debugIdOf = (headers: Readonly<Record<string, string>>): Option.Option<DebugId> => {
  const raw = Object.entries(headers).find(([key]) => key.toLowerCase() === "debug-id")?.[1]
  return Option.flatMap(Option.fromUndefinedOr(raw), (value) => decodeDebugId(value.toLowerCase()))
}

const indexManifestFiles = (manifest: BundleManifest, byPath: ReadonlyMap<string, ZipEntry>) =>
  Object.entries(manifest.files).flatMap(([path, info]) => {
    const entry = byPath.get(path)
    return entry === undefined
      ? []
      : [
          {
            path,
            url: info.url,
            type: info.type,
            debugId: debugIdOf(info.headers),
            size: entry.uncompressedSize,
          },
        ]
  })

export const prepareBundle = (zip: Uint8Array, checksum: Checksum) =>
  Effect.gen(function* () {
    const entriesResult = readZipEntries(zip)
    if (Result.isFailure(entriesResult)) return yield* invalid("产物不是有效的 zip")
    const entries = entriesResult.success
    if (entries.length === 0) return yield* invalid("产物不是有效的 zip")
    if (entries.length > ARTIFACTS_MAX_ARTIFACTS) {
      return yield* tooLarge(`产物条目超过 ${ARTIFACTS_MAX_ARTIFACTS} 个`)
    }
    let uncompressed = 0
    for (const entry of entries) {
      if (entry.uncompressedSize > ARTIFACTS_MAX_FILE_BYTES) {
        return yield* tooLarge(`产物内文件超过 ${ARTIFACTS_MAX_FILE_BYTES} 字节: ${entry.path}`)
      }
      uncompressed += entry.uncompressedSize
    }
    if (uncompressed > ARTIFACTS_MAX_UNCOMPRESSED_BYTES) {
      return yield* tooLarge(`产物解压后超过 ${ARTIFACTS_MAX_UNCOMPRESSED_BYTES} 字节`)
    }

    const byPath = new Map(entries.map((entry) => [entry.path, entry]))
    if (!byPath.has(MANIFEST_PATH)) return yield* invalid("产物缺少 manifest.json")
    const contentResult = readZipFile(zip, MANIFEST_PATH)
    if (Result.isFailure(contentResult)) return yield* invalid("manifest.json 无法解压")
    const content = contentResult.success
    const manifest = yield* decodeManifest(utf8.decode(content)).pipe(
      Effect.mapError(() => invalid("manifest.json 不符合产物清单格式")),
    )

    const files = indexManifestFiles(manifest, byPath).map(({ path, url, type, debugId }) => ({
      path,
      url,
      type,
      debugId: Option.getOrNull(debugId),
    }))
    if (files.length === 0) return yield* invalid("产物清单没有可索引的文件")

    return {
      checksum,
      size: zip.length,
      artifactCount: files.length,
      hasDebugIds: files.some((file) => file.debugId !== null),
      files,
    } satisfies PreparedBundle
  })

export type LoadedBundle = {
  readonly entries: readonly {
    readonly path: string
    readonly url: string
    readonly type: SourceFileType
    readonly debugId: Option.Option<DebugId>
    readonly size: number
  }[]
  readonly read: (path: string) => Option.Option<Uint8Array>
}

export const loadBundle = (zip: Uint8Array): Option.Option<LoadedBundle> => {
  const entriesResult = readZipEntries(zip)
  if (Result.isFailure(entriesResult)) return Option.none()
  const byPath = new Map(entriesResult.success.map((entry) => [entry.path, entry]))
  if (!byPath.has(MANIFEST_PATH)) return Option.none()
  const contentResult = readZipFile(zip, MANIFEST_PATH)
  if (Result.isFailure(contentResult)) return Option.none()
  return Option.map(decodeManifestOption(utf8.decode(contentResult.success)), (manifest) => ({
    entries: indexManifestFiles(manifest, byPath),
    read: (path) => {
      if (!byPath.has(path)) return Option.none()
      const read = readZipFile(zip, path)
      return Result.isFailure(read) ? Option.none() : Option.some(read.success)
    },
  }))
}
