import { IssueSchema, IssueStatusSchema } from "@watchpost/issues";
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

const defaultLimit = 50;
const maxLimit = 200;

export class IssueStoreUnavailable extends Schema.TaggedError<
  IssueStoreUnavailable,
  { readonly brand: unique symbol }
>()("IssueStoreUnavailable", { detail: Schema.String }, { httpApiStatus: 503 }) {}

export class IssueNotFound extends Schema.TaggedError<
  IssueNotFound,
  { readonly brand: unique symbol }
>()("IssueNotFound", { detail: Schema.String }, { httpApiStatus: 404 }) {}

const collectionParams = Schema.Struct({ projectId: Schema.String });
const issueParams = Schema.Struct({ projectId: Schema.String, issueId: Schema.String });
const listQuery = Schema.Struct({
  status: Schema.optional(IssueStatusSchema),
  limit: Schema.optional(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: maxLimit }))),
});
const statusPayload = Schema.Struct({ status: IssueStatusSchema });

export type ListIssuesArgs = {
  readonly params: typeof collectionParams.Type;
  readonly query: typeof listQuery.Type;
};

export type SetIssueStatusArgs = {
  readonly params: typeof issueParams.Type;
  readonly payload: typeof statusPayload.Type;
};

export const issuesGroup = HttpApiGroup.make("issues")
  .add(
    HttpApiEndpoint.get("listIssues", "/api/:projectId/issues", {
      params: collectionParams,
      query: listQuery,
      success: Schema.Struct({ issues: Schema.Array(IssueSchema) }),
      error: [IssueStoreUnavailable],
    }),
  )
  .add(
    HttpApiEndpoint.patch("setIssueStatus", "/api/:projectId/issues/:issueId", {
      params: issueParams,
      payload: statusPayload,
      success: IssueSchema,
      error: [IssueStoreUnavailable, IssueNotFound],
    }),
  );

export const issuesLimit = {
  default: defaultLimit,
  max: maxLimit,
};
