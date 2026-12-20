import type { OrganizationId, ProjectId } from "@watchpost/projects"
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

export type BundleCursor = {
  readonly timestamp: number
  readonly id: string
}

export type BundleSummary = {
  readonly bundleId: string
  readonly release: string | null
  readonly dist: string | null
  readonly fileCount: number
  readonly size: number
  readonly hasDebugIds: boolean
  readonly debugIds: readonly string[]
  readonly dateUploaded: number
  readonly expiresAt: number
}

export type BundleEntry = BundleFile & { readonly size: number }

export type BundleDetail = {
  readonly summary: BundleSummary
  readonly entries: readonly BundleEntry[]
}

export type ListBundlesRequest = {
  readonly projectId: ProjectId
  readonly query: Option.Option<string>
  readonly cursor: Option.Option<BundleCursor>
  readonly limit: number
}

export type ListedBundles = {
  readonly bundles: readonly BundleSummary[]
  readonly nextCursor: Option.Option<BundleCursor>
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
})
export type ArtifactBundle = typeof ArtifactBundleSchema.Type

export const ArtifactBundleFileSchema = Schema.Struct({
  path: Schema.String,
  url: Schema.String,
  type: SourceFileTypeSchema,
  debugId: Schema.OptionFromNullOr(Schema.String),
  size: Schema.Int,
})
export type ArtifactBundleFile = typeof ArtifactBundleFileSchema.Type

export const ArtifactBundleDetailSchema = Schema.Struct({
  bundle: ArtifactBundleSchema,
  files: Schema.Array(ArtifactBundleFileSchema),
})
export type ArtifactBundleDetail = typeof ArtifactBundleDetailSchema.Type
