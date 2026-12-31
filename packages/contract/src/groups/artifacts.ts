import {
  ArtifactBundleDetailSchema,
  ArtifactBundleSchema,
  type ArtifactBundle,
  type ArtifactBundleDetail,
  type ArtifactBundleFile,
} from "@watchpost/artifacts"
import { HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api"

import { Authorization, endpointAnnotations } from "../authorization.ts"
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
    }).annotateMerge(endpointAnnotations("project:read", "列出制品包")),
    HttpApiEndpoint.get("getArtifactBundle", "/:bundleId", {
      params: ArtifactBundleParamsSchema,
      success: ArtifactBundleDetailSchema,
    }).annotateMerge(endpointAnnotations("project:read", "获取制品包详情")),
    HttpApiEndpoint.delete("deleteArtifactBundle", "/:bundleId", {
      params: ArtifactBundleParamsSchema,
      success: DeletedSchema,
    }).annotateMerge(endpointAnnotations("project:write", "删除制品包")),
  )
  .prefix("/api/:projectId/artifact-bundles")
  .middleware(Authorization)
  .annotate(OpenApi.Title, "制品包")
  .annotate(OpenApi.Description, "项目上传的 Source Map 制品包")
