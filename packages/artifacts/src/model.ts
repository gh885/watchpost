import type { OrganizationId, ProjectId } from "@watchpost/projects"
import type { Cursor } from "@watchpost/wire"
import { type Option, Schema } from "effect"

const optionalString = Schema.optionalKey(Schema.String)

export const ChecksumSchema = Schema.String.check(Schema.isPattern(/^[0-9a-f]{40}$/u))
export type Checksum = typeof ChecksumSchema.Type

export const checksumList = (values: readonly string[]): readonly Checksum[] =>
  values.filter(Schema.is(ChecksumSchema))

export const DebugIdSchema = Schema.String.check(
  Schema.isPattern(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u),
).pipe(Schema.brand("DebugId"))
export type DebugId = typeof DebugIdSchema.Type

export const SOURCE_FILE_TYPE_VALUES = [
  "minified_source",
  "minified_source_indexed",
  "source_map",
  "source",
  "indexed_ram_bundle",
] as const
export const SourceFileTypeSchema = Schema.Literals(SOURCE_FILE_TYPE_VALUES)
export type SourceFileType = typeof SourceFileTypeSchema.Type

export const ManifestFileSchema = Schema.Struct({
  url: Schema.String,
  type: SourceFileTypeSchema,
  headers: Schema.Record(Schema.String, Schema.String),
})
export type ManifestFile = typeof ManifestFileSchema.Type

export const BundleManifestSchema = Schema.Struct({
  files: Schema.Record(Schema.String, ManifestFileSchema),
  org: optionalString,
  project: optionalString,
  release: optionalString,
  dist: optionalString,
  debug_id: optionalString,
})
export type BundleManifest = typeof BundleManifestSchema.Type

export const ASSEMBLE_STATE_VALUES = ["not_found", "created", "assembling", "ok", "error"] as const
export const AssembleStateSchema = Schema.Literals(ASSEMBLE_STATE_VALUES)
export type AssembleState = typeof AssembleStateSchema.Type

export const AssembleResultSchema = Schema.Struct({
  state: AssembleStateSchema,
  missingChunks: Schema.Array(ChecksumSchema),
})
export type AssembleResult = typeof AssembleResultSchema.Type

export const ARTIFACTS_CHUNK_BYTES = 8_388_608
export const ARTIFACTS_CHUNKS_PER_REQUEST = 64
export const ARTIFACTS_MAX_BUNDLE_BYTES = 33_554_432
export const ARTIFACTS_MAX_REQUEST_BYTES = 33_554_432
export const ARTIFACTS_MAX_UNCOMPRESSED_BYTES = 268_435_456
export const ARTIFACTS_MAX_FILE_BYTES = 33_554_432
export const ARTIFACTS_MAX_ARTIFACTS = 20_000
export const ARTIFACTS_CHUNK_RETENTION_HOURS = 24
export const ARTIFACT_BUNDLE_PAGE_DEFAULT = 25
export const ARTIFACT_BUNDLE_PAGE_MAX = 100

export const ChunkOptionsSchema = Schema.Struct({
  url: Schema.String,
  chunkSize: Schema.Int,
  chunksPerRequest: Schema.Int,
  maxFileSize: Schema.Int,
  maxRequestSize: Schema.Int,
  concurrency: Schema.Int,
  hashAlgorithm: Schema.Literal("sha1"),
  compression: Schema.Array(Schema.String),
  accept: Schema.Array(Schema.String),
})
export type ChunkOptions = typeof ChunkOptionsSchema.Type

export type ArtifactBundleId = string

export type BundleFile = {
  readonly path: string
  readonly url: string
  readonly type: SourceFileType
  readonly debugId: DebugId | null
}

export type PreparedBundle = {
  readonly checksum: Checksum
  readonly size: number
  readonly artifactCount: number
  readonly hasDebugIds: boolean
  readonly files: readonly BundleFile[]
}

export type BundleProject = {
  readonly organizationId: OrganizationId
  readonly projectIds: readonly ProjectId[]
}

export type ListBundlesRequest = {
  readonly projectId: ProjectId
  readonly query: Option.Option<string>
  readonly cursor: Option.Option<Cursor>
  readonly limit: number
}

export const ArtifactBundleSchema = Schema.Struct({
  bundleId: Schema.String,
  release: Schema.OptionFromNullOr(Schema.String),
  dist: Schema.OptionFromNullOr(Schema.String),
  fileCount: Schema.Int,
  size: Schema.Int,
  hasDebugIds: Schema.Boolean,
  debugIds: Schema.Array(Schema.String),
  dateUploaded: Schema.Int,
  expiresAt: Schema.Int,
}).annotate({
  identifier: "ArtifactBundle",
  title: "制品包",
  description: "已上传的 Source Map 制品包摘要",
})
export type ArtifactBundle = typeof ArtifactBundleSchema.Type

export const ArtifactBundleFileSchema = Schema.Struct({
  path: Schema.String,
  url: Schema.String,
  type: SourceFileTypeSchema,
  debugId: Schema.OptionFromNullOr(Schema.String),
  size: Schema.Int,
}).annotate({
  identifier: "ArtifactBundleFile",
  title: "制品包文件",
  description: "制品包内的单个文件",
})
export type ArtifactBundleFile = typeof ArtifactBundleFileSchema.Type

export const ArtifactBundleDetailSchema = Schema.Struct({
  bundle: ArtifactBundleSchema,
  files: Schema.Array(ArtifactBundleFileSchema),
}).annotate({
  identifier: "ArtifactBundleDetail",
  title: "制品包详情",
  description: "制品包摘要及其文件列表",
})
export type ArtifactBundleDetail = typeof ArtifactBundleDetailSchema.Type
