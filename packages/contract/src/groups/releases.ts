import { CorruptError, InvalidError, NotFoundError, UnavailableError } from "@watchpost/failure"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

import { Authorization } from "../authorization.ts"
import { NextCursorSchema, PageLimitSchema } from "../schema/pagination.ts"
import { IssueParamsSchema, ProjectParamsSchema, ReleaseParamsSchema } from "../schema/params.ts"
import { CursorSchema } from "../schema/vocabulary.ts"

const errors = [InvalidError, CorruptError, NotFoundError, UnavailableError]

const ReleaseSummarySchema = Schema.Struct({
  version: Schema.String,
  created_at: Schema.Finite,
  released_at: Schema.OptionFromNullOr(Schema.Finite),
  first_seen: Schema.Finite,
  last_seen: Schema.Finite,
  new_groups: Schema.Int,
})

export type ReleaseSummary = typeof ReleaseSummarySchema.Type

const IssueReleaseSchema = Schema.Struct({
  version: Schema.String,
  environment: Schema.String,
  first_seen: Schema.Finite,
  last_seen: Schema.Finite,
})

export type IssueRelease = typeof IssueReleaseSchema.Type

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
  .add(listReleasesEndpoint, getReleaseEndpoint, listIssueReleasesEndpoint)
  .middleware(Authorization)

export type ListReleasesArgs = {
  readonly query: HttpApiEndpoint.Query<typeof listReleasesEndpoint>["Type"]
}

export type ReleaseArgs = {
  readonly params: HttpApiEndpoint.Params<typeof getReleaseEndpoint>["Type"]
}

export type IssueReleasesArgs = {
  readonly params: HttpApiEndpoint.Params<typeof listIssueReleasesEndpoint>["Type"]
}
