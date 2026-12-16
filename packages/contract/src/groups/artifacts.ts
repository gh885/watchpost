import { TooLargeError } from "@watchpost/failure"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

import { Authorization } from "../authorization.ts"
import { DeletedSchema, SearchPageQuerySchema, paginated } from "../schema/pagination.ts"
import { ArtifactBundleParamsSchema, ProjectParamsSchema } from "../schema/params.ts"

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

const ArtifactBundleFileSchema = Schema.Struct({
  path: Schema.String,
  url: Schema.String,
  type: Schema.Literals([
    "minified_source",
    "minified_source_indexed",
    "source_map",
    "source",
    "indexed_ram_bundle",
  ]),
  debugId: Schema.OptionFromNullOr(Schema.String),
  size: Schema.Int,
})

export type ArtifactBundleFile = typeof ArtifactBundleFileSchema.Type

const ArtifactBundleDetailSchema = Schema.Struct({
  bundle: ArtifactBundleSchema,
  files: Schema.Array(ArtifactBundleFileSchema),
})

export type ArtifactBundleDetail = typeof ArtifactBundleDetailSchema.Type

export const artifactsGroup = HttpApiGroup.make("artifacts")
  .add(
    HttpApiEndpoint.get("listArtifactBundles", "/", {
      params: ProjectParamsSchema,
      query: SearchPageQuerySchema,
      success: paginated("bundles", ArtifactBundleSchema),
      error: TooLargeError,
    }),
    HttpApiEndpoint.get("getArtifactBundle", "/:bundleId", {
      params: ArtifactBundleParamsSchema,
      success: ArtifactBundleDetailSchema,
      error: TooLargeError,
    }),
    HttpApiEndpoint.delete("deleteArtifactBundle", "/:bundleId", {
      params: ArtifactBundleParamsSchema,
      success: DeletedSchema,
      error: TooLargeError,
    }),
  )
  .prefix("/api/:projectId/artifact-bundles")
  .middleware(Authorization)
