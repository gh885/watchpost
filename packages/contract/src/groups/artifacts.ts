import {
  CorruptError,
  DeniedError,
  InvalidError,
  NotFoundError,
  TooLargeError,
  UnauthenticatedError,
  UnavailableError,
} from "@watchpost/failure"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

import { Authorization } from "../authorization.ts"
import { NextCursorSchema, PageLimitSchema } from "../schema/pagination.ts"
import { ArtifactBundleParamsSchema, ProjectParamsSchema } from "../schema/params.ts"
import { CursorSchema } from "../schema/vocabulary.ts"

const errors = [
  UnauthenticatedError,
  DeniedError,
  InvalidError,
  CorruptError,
  NotFoundError,
  TooLargeError,
  UnavailableError,
]

const ArtifactBundleSchema = Schema.Struct({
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

const listQuery = Schema.Struct({
  query: Schema.optionalKey(Schema.String),
  limit: Schema.optionalKey(PageLimitSchema),
  cursor: Schema.optionalKey(CursorSchema),
})

const listArtifactBundlesEndpoint = HttpApiEndpoint.get(
  "listArtifactBundles",
  "/api/:projectId/artifact-bundles",
  {
    params: ProjectParamsSchema,
    query: listQuery,
    success: Schema.Struct({
      bundles: Schema.Array(ArtifactBundleSchema),
      nextCursor: NextCursorSchema,
    }),
    error: errors,
  },
)

const getArtifactBundleEndpoint = HttpApiEndpoint.get(
  "getArtifactBundle",
  "/api/:projectId/artifact-bundles/:bundleId",
  {
    params: ArtifactBundleParamsSchema,
    success: ArtifactBundleDetailSchema,
    error: errors,
  },
)

const deleteArtifactBundleEndpoint = HttpApiEndpoint.delete(
  "deleteArtifactBundle",
  "/api/:projectId/artifact-bundles/:bundleId",
  {
    params: ArtifactBundleParamsSchema,
    success: Schema.Struct({ deleted: Schema.Boolean }),
    error: errors,
  },
)

export const artifactsGroup = HttpApiGroup.make("artifacts")
  .add(listArtifactBundlesEndpoint, getArtifactBundleEndpoint, deleteArtifactBundleEndpoint)
  .middleware(Authorization)

export type ListArtifactBundlesArgs = {
  readonly query: HttpApiEndpoint.Query<typeof listArtifactBundlesEndpoint>["Type"]
}

export type ArtifactBundleArgs = {
  readonly params: HttpApiEndpoint.Params<typeof getArtifactBundleEndpoint>["Type"]
}
