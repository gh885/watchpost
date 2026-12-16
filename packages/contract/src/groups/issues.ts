import { EventIdSchema, LevelSchema, TimestampSchema } from "@watchpost/events/interfaces"
import { StoredEventSchema } from "@watchpost/eventstore"
import {
  IssueIdSchema,
  IssuePrioritySchema,
  IssueSchema,
  IssueSortSchema,
  IssueStatusSchema,
  IssueTagSortSchema,
  IssueTagsSchema,
  IssueTrendRangeSchema,
  SavedIssueViewInputSchema,
  SavedIssueViewSchema,
  StatusActivitySchema,
} from "@watchpost/issues"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

import { Authorization } from "../authorization.ts"
import { eventFilterFields, validEventRange } from "../schema/filters.ts"
import {
  DeletedSchema,
  PAGE_LIMIT_MAX,
  PageLimitSchema,
  UpdatedSchema,
  pageQueryFields,
  paginated,
} from "../schema/pagination.ts"
import { IssueParamsSchema, ProjectParamsSchema, SavedViewParamsSchema } from "../schema/params.ts"

const opt = Schema.optionalKey
const maybe = Schema.OptionFromNullOr
const issueIds = Schema.Array(IssueIdSchema).check(Schema.isBetweenLength(1, PAGE_LIMIT_MAX))

const eventEdgeSchema = Schema.Struct({
  eventId: EventIdSchema,
  release: maybe(Schema.String),
  timestamp: TimestampSchema,
})

export const issuesGroup = HttpApiGroup.make("issues")
  .add(
    HttpApiEndpoint.get("listIssues", "/issues", {
      params: ProjectParamsSchema,
      query: Schema.Struct({
        status: opt(IssueStatusSchema),
        ...eventFilterFields,
        search: opt(Schema.String),
        level: opt(LevelSchema),
        environments: opt(Schema.Array(Schema.String)),
        sort: opt(IssueSortSchema),
        trend: opt(IssueTrendRangeSchema),
        ...pageQueryFields,
      }),
      success: paginated("issues", IssueSchema),
    }),
    HttpApiEndpoint.get("getIssue", "/issues/:issueId", {
      params: IssueParamsSchema,
      query: Schema.Struct({ ...eventFilterFields, trend: opt(IssueTrendRangeSchema) }).check(
        validEventRange,
      ),
      success: IssueSchema,
    }),
    HttpApiEndpoint.get("listIssueTags", "/issues/:issueId/tags", {
      params: IssueParamsSchema,
      query: Schema.Struct({
        ...eventFilterFields,
        key: opt(Schema.String),
        search: opt(Schema.String),
        sort: opt(IssueTagSortSchema),
        limit: opt(PageLimitSchema),
        offset: opt(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
      }).check(validEventRange),
      success: IssueTagsSchema,
    }),
    HttpApiEndpoint.patch("setIssueStatus", "/issues/:issueId", {
      params: IssueParamsSchema,
      payload: Schema.Struct({
        status: IssueStatusSchema,
        resolvedInNextRelease: opt(Schema.Boolean),
      }),
      success: IssueSchema,
    }),
    HttpApiEndpoint.delete("deleteIssue", "/issues/:issueId", {
      params: IssueParamsSchema,
      success: DeletedSchema,
    }),
    HttpApiEndpoint.patch("setIssuePriority", "/issues/:issueId/priority", {
      params: IssueParamsSchema,
      payload: Schema.Struct({ priority: IssuePrioritySchema }),
      success: IssueSchema,
    }),
    HttpApiEndpoint.patch("setIssueAssignee", "/issues/:issueId/assignee", {
      params: IssueParamsSchema,
      payload: Schema.Struct({ assigneeId: Schema.NullOr(Schema.String) }),
      success: IssueSchema,
    }),
    HttpApiEndpoint.patch("setIssuesStatus", "/issue-batch/status", {
      params: ProjectParamsSchema,
      payload: Schema.Struct({ issueIds, status: IssueStatusSchema }),
      success: UpdatedSchema,
    }),
    HttpApiEndpoint.patch("setIssuesPriority", "/issue-batch/priority", {
      params: ProjectParamsSchema,
      payload: Schema.Struct({ issueIds, priority: IssuePrioritySchema }),
      success: UpdatedSchema,
    }),
    HttpApiEndpoint.get("selectIssueEvent", "/issues/:issueId/event", {
      params: IssueParamsSchema,
      query: Schema.Struct({ ...eventFilterFields, eventId: opt(EventIdSchema) }).check(
        validEventRange,
      ),
      success: Schema.Struct({
        first: maybe(eventEdgeSchema),
        latest: maybe(eventEdgeSchema),
        selected: maybe(StoredEventSchema),
        previous: maybe(EventIdSchema),
        next: maybe(EventIdSchema),
      }),
    }),
    HttpApiEndpoint.get("listIssueActivity", "/issues/:issueId/activity", {
      params: IssueParamsSchema,
      query: Schema.Struct(pageQueryFields),
      success: paginated("activities", StatusActivitySchema),
    }),
    HttpApiEndpoint.get("listSavedViews", "/issue-views", {
      params: ProjectParamsSchema,
      success: Schema.Struct({ views: Schema.Array(SavedIssueViewSchema) }),
    }),
    HttpApiEndpoint.post("createSavedView", "/issue-views", {
      params: ProjectParamsSchema,
      payload: SavedIssueViewInputSchema,
      success: SavedIssueViewSchema,
    }),
    HttpApiEndpoint.patch("updateSavedView", "/issue-views/:viewId", {
      params: SavedViewParamsSchema,
      payload: SavedIssueViewInputSchema,
      success: SavedIssueViewSchema,
    }),
    HttpApiEndpoint.delete("deleteSavedView", "/issue-views/:viewId", {
      params: SavedViewParamsSchema,
      success: DeletedSchema,
    }),
    HttpApiEndpoint.get("getIssueTagValues", "/issue-tag-values", {
      params: ProjectParamsSchema,
      query: Schema.Struct({
        key: Schema.String,
        search: opt(Schema.String),
        limit: opt(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 50 }))),
      }),
      success: Schema.Struct({
        values: Schema.Array(Schema.Struct({ value: Schema.String, count: Schema.Int })),
      }),
    }),
  )
  .prefix("/api/:projectId")
  .middleware(Authorization)
