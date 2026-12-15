import {
  CorruptError,
  DeniedError,
  InvalidError,
  NotFoundError,
  UnavailableError,
} from "@watchpost/failure"
import {
  IssueReleaseSchema,
  ReleaseCommitSchema,
  ReleaseDeploySchema,
  ReleaseFileChangeSchema,
  ReleaseStatusSchema,
  ReleaseSummarySchema,
} from "@watchpost/releases"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

import { Authorization } from "../authorization.ts"
import { NextCursorSchema, PageLimitSchema } from "../schema/pagination.ts"
import { IssueParamsSchema, ProjectParamsSchema, ReleaseParamsSchema } from "../schema/params.ts"
import { CursorSchema } from "../schema/vocabulary.ts"

const errors = [DeniedError, InvalidError, CorruptError, NotFoundError, UnavailableError]

const listQuery = Schema.Struct({
  query: Schema.optionalKey(Schema.String),
  limit: Schema.optionalKey(PageLimitSchema),
  cursor: Schema.optionalKey(CursorSchema),
})

const listReleasesEndpoint = HttpApiEndpoint.get("listReleases", "/api/:projectId/releases", {
  params: ProjectParamsSchema,
  query: listQuery,
  success: Schema.Struct({
    releases: Schema.Array(ReleaseSummarySchema),
    nextCursor: NextCursorSchema,
  }),
  error: errors,
})

const getReleaseEndpoint = HttpApiEndpoint.get("getRelease", "/api/:projectId/releases/:version", {
  params: ReleaseParamsSchema,
  success: ReleaseSummarySchema,
  error: errors,
})

const updateReleaseEndpoint = HttpApiEndpoint.patch(
  "updateRelease",
  "/api/:projectId/releases/:version",
  {
    params: ReleaseParamsSchema,
    payload: Schema.Struct({ status: ReleaseStatusSchema }),
    success: ReleaseSummarySchema,
    error: errors,
  },
)

const listReleaseCommitsEndpoint = HttpApiEndpoint.get(
  "listReleaseCommits",
  "/api/:projectId/releases/:version/commits",
  {
    params: ReleaseParamsSchema,
    success: Schema.Struct({ commits: Schema.Array(ReleaseCommitSchema) }),
    error: errors,
  },
)

const listReleaseFilesEndpoint = HttpApiEndpoint.get(
  "listReleaseFiles",
  "/api/:projectId/releases/:version/files",
  {
    params: ReleaseParamsSchema,
    success: Schema.Struct({ files: Schema.Array(ReleaseFileChangeSchema) }),
    error: errors,
  },
)

const listReleaseDeploysEndpoint = HttpApiEndpoint.get(
  "listReleaseDeploys",
  "/api/:projectId/releases/:version/deploys",
  {
    params: ReleaseParamsSchema,
    success: Schema.Struct({ deploys: Schema.Array(ReleaseDeploySchema) }),
    error: errors,
  },
)

const listIssueReleasesEndpoint = HttpApiEndpoint.get(
  "listIssueReleases",
  "/api/:projectId/issues/:issueId/releases",
  {
    params: IssueParamsSchema,
    success: Schema.Struct({ releases: Schema.Array(IssueReleaseSchema) }),
    error: errors,
  },
)

export const releasesGroup = HttpApiGroup.make("releases")
  .add(
    listReleasesEndpoint,
    getReleaseEndpoint,
    updateReleaseEndpoint,
    listReleaseCommitsEndpoint,
    listReleaseFilesEndpoint,
    listReleaseDeploysEndpoint,
    listIssueReleasesEndpoint,
  )
  .middleware(Authorization)

export type {
  IssueRelease,
  ReleaseCommit,
  ReleaseDeploy,
  ReleaseFileChange,
  ReleaseStatus,
  ReleaseSummary,
} from "@watchpost/releases"

export type ListReleasesArgs = {
  readonly query: HttpApiEndpoint.Query<typeof listReleasesEndpoint>["Type"]
}

export type ReleaseArgs = {
  readonly params: HttpApiEndpoint.Params<typeof getReleaseEndpoint>["Type"]
}

export type UpdateReleaseArgs = {
  readonly params: HttpApiEndpoint.Params<typeof updateReleaseEndpoint>["Type"]
  readonly payload: HttpApiEndpoint.Payload<typeof updateReleaseEndpoint>["Type"]
}

export type IssueReleasesArgs = {
  readonly params: HttpApiEndpoint.Params<typeof listIssueReleasesEndpoint>["Type"]
}
