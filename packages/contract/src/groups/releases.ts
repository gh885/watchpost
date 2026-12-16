import {
  IssueReleaseSchema,
  ReleaseCommitSchema,
  ReleaseDeploySchema,
  ReleaseFileChangeSchema,
  ReleaseStatusSchema,
  ReleaseSummarySchema,
} from "@watchpost/releases"
import { Record, Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

import { Authorization } from "../authorization.ts"
import { SearchPageQuerySchema, paginated } from "../schema/pagination.ts"
import { IssueParamsSchema, ProjectParamsSchema, ReleaseParamsSchema } from "../schema/params.ts"

const releaseList = <const Name extends string, const Key extends string, S extends Schema.Top>(
  name: Name,
  key: Key,
  item: S,
) =>
  HttpApiEndpoint.get(name, `/releases/:version/${key}`, {
    params: ReleaseParamsSchema,
    success: Schema.Struct(Record.singleton(key, Schema.Array(item))),
  })

export const releasesGroup = HttpApiGroup.make("releases")
  .add(
    HttpApiEndpoint.get("listReleases", "/releases", {
      params: ProjectParamsSchema,
      query: SearchPageQuerySchema,
      success: paginated("releases", ReleaseSummarySchema),
    }),
    HttpApiEndpoint.get("getRelease", "/releases/:version", {
      params: ReleaseParamsSchema,
      success: ReleaseSummarySchema,
    }),
    HttpApiEndpoint.patch("updateRelease", "/releases/:version", {
      params: ReleaseParamsSchema,
      payload: Schema.Struct({ status: ReleaseStatusSchema }),
      success: ReleaseSummarySchema,
    }),
    releaseList("listReleaseCommits", "commits", ReleaseCommitSchema),
    releaseList("listReleaseFiles", "files", ReleaseFileChangeSchema),
    releaseList("listReleaseDeploys", "deploys", ReleaseDeploySchema),
    HttpApiEndpoint.get("listIssueReleases", "/issues/:issueId/releases", {
      params: IssueParamsSchema,
      success: Schema.Struct({ releases: Schema.Array(IssueReleaseSchema) }),
    }),
  )
  .prefix("/api/:projectId")
  .middleware(Authorization)

export type {
  IssueRelease,
  ReleaseCommit,
  ReleaseDeploy,
  ReleaseFileChange,
  ReleaseStatus,
  ReleaseSummary,
} from "@watchpost/releases"
