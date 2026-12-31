import {
  IssueReleaseSchema,
  ReleaseCommitSchema,
  ReleaseDeploySchema,
  ReleaseFileChangeSchema,
  ReleaseStatusSchema,
  ReleaseSummarySchema,
} from "@watchpost/releases"
import { Record, Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api"

import { Authorization, RequiredScope } from "../authorization.ts"
import { SearchPageQuerySchema, paginated } from "../schema/pagination.ts"
import { IssueParamsSchema, ProjectParamsSchema, ReleaseParamsSchema } from "../schema/params.ts"

const releaseList = <const Name extends string, const Key extends string, S extends Schema.Top>(
  name: Name,
  key: Key,
  item: S,
  summary: string,
) =>
  HttpApiEndpoint.get(name, `/releases/:version/${key}`, {
    params: ReleaseParamsSchema,
    success: Schema.Struct(Record.singleton(key, Schema.Array(item))),
  })
    .annotate(RequiredScope, "project:read")
    .annotate(OpenApi.Summary, summary)

export const releasesGroup = HttpApiGroup.make("releases")
  .add(
    HttpApiEndpoint.get("listReleases", "/releases", {
      params: ProjectParamsSchema,
      query: SearchPageQuerySchema,
      success: paginated("releases", ReleaseSummarySchema),
    })
      .annotate(RequiredScope, "project:read")
      .annotate(OpenApi.Summary, "列出发布"),
    HttpApiEndpoint.get("getRelease", "/releases/:version", {
      params: ReleaseParamsSchema,
      success: ReleaseSummarySchema,
    })
      .annotate(RequiredScope, "project:read")
      .annotate(OpenApi.Summary, "获取发布详情"),
    HttpApiEndpoint.patch("updateRelease", "/releases/:version", {
      params: ReleaseParamsSchema,
      payload: Schema.Struct({ status: ReleaseStatusSchema }),
      success: ReleaseSummarySchema,
    })
      .annotate(RequiredScope, "project:write")
      .annotate(OpenApi.Summary, "更新发布状态"),
    releaseList("listReleaseCommits", "commits", ReleaseCommitSchema, "列出发布提交"),
    releaseList("listReleaseFiles", "files", ReleaseFileChangeSchema, "列出发布文件变更"),
    releaseList("listReleaseDeploys", "deploys", ReleaseDeploySchema, "列出发布部署"),
    HttpApiEndpoint.get("listIssueReleases", "/issues/:issueId/releases", {
      params: IssueParamsSchema,
      success: Schema.Struct({ releases: Schema.Array(IssueReleaseSchema) }),
    })
      .annotate(RequiredScope, "event:read")
      .annotate(OpenApi.Summary, "列出问题关联发布"),
  )
  .prefix("/api/:projectId")
  .middleware(Authorization)
  .annotate(OpenApi.Title, "发布")
  .annotate(OpenApi.Description, "版本发布、提交、文件变更与部署记录")

export type {
  IssueRelease,
  ReleaseCommit,
  ReleaseDeploy,
  ReleaseFileChange,
  ReleaseStatus,
  ReleaseSummary,
} from "@watchpost/releases"
