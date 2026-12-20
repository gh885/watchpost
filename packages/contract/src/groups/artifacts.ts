import {
  ArtifactBundleDetailSchema,
  ArtifactBundleSchema,
  type ArtifactBundle,
  type ArtifactBundleDetail,
  type ArtifactBundleFile,
} from "@watchpost/artifacts"
import { TooLargeError } from "@watchpost/failure"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

import { Authorization } from "../authorization.ts"
import { DeletedSchema, SearchPageQuerySchema, paginated } from "../schema/pagination.ts"
import { ArtifactBundleParamsSchema, ProjectParamsSchema } from "../schema/params.ts"

export { ArtifactBundleSchema }
export type { ArtifactBundle, ArtifactBundleDetail, ArtifactBundleFile }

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
