import { InvalidError, TooLargeError } from "@watchpost/failure"
import { Effect, Option, Schema } from "effect"

import {
  ARTIFACTS_MAX_ARTIFACTS,
  ARTIFACTS_MAX_FILE_BYTES,
  ARTIFACTS_MAX_UNCOMPRESSED_BYTES,
  type BundleFile,
  BundleManifestSchema,
  type Checksum,
  type SourceFileType,
  type DebugId,
  DebugIdSchema,
  type PreparedBundle,
} from "./model.ts"
import { readZipEntries, readZipFile, type ZipEntry } from "./zip.ts"

const MANIFEST_PATH = "manifest.json"

const invalid = (reason: string) => new InvalidError({ reason })

const tooLarge = (reason: string) => new TooLargeError({ reason })

const decodeManifest = Schema.decodeEffect(Schema.fromJsonString(BundleManifestSchema))

const normalizedHeaders = (headers: Readonly<Record<string, string>>) =>
  Object.fromEntries(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]))

const parseDebugId = (raw: Option.Option<string>): Option.Option<DebugId> =>
  Option.flatMap(raw, (value) => Schema.decodeOption(DebugIdSchema)(value.toLowerCase()))

const readManifest = (zip: Uint8Array, entry: ZipEntry) =>
  Effect.gen(function* () {
    const content = readZipFile(zip, entry)
    if (content === null) return yield* invalid("manifest.json 无法解压")
    return yield* decodeManifest(new TextDecoder("utf-8").decode(content)).pipe(
      Effect.mapError(() => invalid("manifest.json 不符合产物清单格式")),
    )
  })

export const prepareBundle = (zip: Uint8Array, checksum: Checksum) =>
  Effect.gen(function* () {
    const entries = readZipEntries(zip)
    if (entries.length === 0) return yield* invalid("产物不是有效的 zip")
    if (entries.length > ARTIFACTS_MAX_ARTIFACTS)
      return yield* tooLarge(`产物条目超过 ${ARTIFACTS_MAX_ARTIFACTS} 个`)
    let uncompressed = 0
    for (const entry of entries) {
      if (entry.uncompressedSize > ARTIFACTS_MAX_FILE_BYTES)
        return yield* tooLarge(`产物内文件超过 ${ARTIFACTS_MAX_FILE_BYTES} 字节: ${entry.path}`)
      uncompressed += entry.uncompressedSize
    }
    if (uncompressed > ARTIFACTS_MAX_UNCOMPRESSED_BYTES)
      return yield* tooLarge(`产物解压后超过 ${ARTIFACTS_MAX_UNCOMPRESSED_BYTES} 字节`)

    const manifestEntry = entries.find((entry) => entry.path === MANIFEST_PATH)
    if (manifestEntry === undefined) return yield* invalid("产物缺少 manifest.json")
    const manifest = yield* readManifest(zip, manifestEntry)
    const paths = new Set(entries.map((entry) => entry.path))

    const files: BundleFile[] = []
    for (const [path, info] of Object.entries(manifest.files)) {
      if (!paths.has(path)) continue
      const debugId = parseDebugId(
        Option.fromUndefinedOr(normalizedHeaders(info.headers)["debug-id"]),
      )
      files.push({
        path,
        url: info.url,
        type: info.type,
        debugId: Option.getOrNull(debugId),
      })
    }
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
    readonly debugId: Option.Option<string>
    readonly size: number
  }[]
  readonly read: (path: string) => Option.Option<Uint8Array>
}

export const loadBundle = (zip: Uint8Array): Option.Option<LoadedBundle> => {
  const entries = readZipEntries(zip)
  const manifestEntry = entries.find((entry) => entry.path === MANIFEST_PATH)
  if (manifestEntry === undefined) return Option.none()
  const content = readZipFile(zip, manifestEntry)
  if (content === null) return Option.none()
  const manifest = Schema.decodeOption(Schema.fromJsonString(BundleManifestSchema))(
    new TextDecoder("utf-8").decode(content),
  )
  if (Option.isNone(manifest)) return Option.none()
  const byPath = new Map(entries.map((entry) => [entry.path, entry]))
  const files = Object.entries(manifest.value.files).flatMap(([path, info]) => {
    const entry = byPath.get(path)
    if (entry === undefined) return []
    return [
      {
        path,
        url: info.url,
        type: info.type,
        debugId: parseDebugId(Option.fromUndefinedOr(normalizedHeaders(info.headers)["debug-id"])),
        size: entry.uncompressedSize,
      },
    ]
  })
  return Option.some({
    entries: files,
    read: (path) => {
      const entry = byPath.get(path)
      if (entry === undefined) return Option.none()
      const file = readZipFile(zip, entry)
      return file === null ? Option.none() : Option.some(file)
    },
  })
}
