import {
  ArtifactBundleDetailSchema,
  ArtifactBundleSchema,
  type ArtifactBundle,
  type ArtifactBundleDetail,
  type ArtifactBundleFile,
} from "@watchpost/artifacts"
import { HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api"

import { Authorization, RequiredScope } from "../authorization.ts"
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
    })
      .annotate(RequiredScope, "project:read")
      .annotate(OpenApi.Summary, "列出制品包"),
    HttpApiEndpoint.get("getArtifactBundle", "/:bundleId", {
      params: ArtifactBundleParamsSchema,
      success: ArtifactBundleDetailSchema,
    })
      .annotate(RequiredScope, "project:read")
      .annotate(OpenApi.Summary, "获取制品包详情"),
    HttpApiEndpoint.delete("deleteArtifactBundle", "/:bundleId", {
      params: ArtifactBundleParamsSchema,
      success: DeletedSchema,
    })
      .annotate(RequiredScope, "project:write")
      .annotate(OpenApi.Summary, "删除制品包"),
  )
  .prefix("/api/:projectId/artifact-bundles")
  .middleware(Authorization)
  .annotate(OpenApi.Title, "制品包")
  .annotate(OpenApi.Description, "项目上传的 Source Map 制品包")
