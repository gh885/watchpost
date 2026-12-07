import {
  CursorSchema,
  IssueIdSchema,
  LevelSchema,
  ProjectIdSchema,
  TimestampSchema,
} from "@watchpost/interfaces"
import { IssueSchema, IssueStatusSchema } from "@watchpost/issues/model"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"
import { Authorization } from "./authorization.ts"
import { PAGE_LIMIT_MAX } from "./pagination.ts"
import { CorruptData, NotFound, ServiceUnavailable } from "./problem.ts"

const collectionParams = Schema.Struct({ projectId: ProjectIdSchema })
const issueParams = Schema.Struct({ projectId: ProjectIdSchema, issueId: IssueIdSchema })
const listQuery = Schema.Struct({
  status: Schema.optional(IssueStatusSchema),
  search: Schema.optional(Schema.String),
  level: Schema.optional(LevelSchema),
  start: Schema.optional(TimestampSchema),
  cursor: Schema.optional(CursorSchema),
  limit: Schema.optional(
    Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: PAGE_LIMIT_MAX })),
  ),
})
const statusPayload = Schema.Struct({ status: IssueStatusSchema })

export type ListIssuesArgs = {
  readonly params: typeof collectionParams.Type
  readonly query: typeof listQuery.Type
}

export type GetIssueArgs = { readonly params: typeof issueParams.Type }

export type SetIssueStatusArgs = {
  readonly params: typeof issueParams.Type
  readonly payload: typeof statusPayload.Type
}

export const issuesGroup = HttpApiGroup.make("issues")
  .add(
    HttpApiEndpoint.get("listIssues", "/api/:projectId/issues", {
      params: collectionParams,
      query: listQuery,
      success: Schema.Struct({
        issues: Schema.Array(IssueSchema),
        nextCursor: Schema.optional(CursorSchema),
      }),
      error: [CorruptData, NotFound, ServiceUnavailable],
    }),
  )
  .add(
    HttpApiEndpoint.patch("setIssueStatus", "/api/:projectId/issues/:issueId", {
      params: issueParams,
      payload: statusPayload,
      success: IssueSchema,
      error: [CorruptData, NotFound, ServiceUnavailable],
    }),
  )
  .add(
    HttpApiEndpoint.get("getIssue", "/api/:projectId/issues/:issueId", {
      params: issueParams,
      success: IssueSchema,
      error: [CorruptData, NotFound, ServiceUnavailable],
    }),
  )
  .middleware(Authorization)
