import { EventIdSchema, LevelSchema, TimestampSchema } from "@watchpost/events/interfaces"
import { EventAttachmentSchema, StoredEventSchema, UserFeedbackSchema } from "@watchpost/eventstore"
import {
  IssueIdSchema,
  IssueMergeResultSchema,
  IssueOccurrenceSchema,
  IssuePrioritySchema,
  IssueSchema,
  IssueSortSchema,
  IssueStatusSchema,
  IssueTagSortSchema,
  IssueTagsSchema,
  IssueTrendRangeSchema,
  MergedIssueSchema,
  RecordedActionSchema,
  SavedIssueViewInputSchema,
  SavedIssueViewSchema,
} from "@watchpost/issues"
import { IssueActivityCursorSchema } from "@watchpost/wire"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

import { Authorization } from "../authorization.ts"
import { eventFilterFields, eventSearchFields, validEventRange } from "../schema/filters.ts"
import {
  DeletedSchema,
  PAGE_LIMIT_MAX,
  PageLimitSchema,
  UpdatedSchema,
  pageQueryFields,
  paginated,
} from "../schema/pagination.ts"
import { IssueParamsSchema, ProjectParamsSchema, SavedViewParamsSchema } from "../schema/params.ts"

const issueIds = Schema.Array(IssueIdSchema).check(Schema.isBetweenLength(1, PAGE_LIMIT_MAX))

const ignoreLimit = Schema.Int.check(Schema.isGreaterThan(0), Schema.isLessThanOrEqualTo(5_256_000))
const issueIgnoreFields = {
  ignoreDuration: Schema.optionalKey(ignoreLimit),
  ignoreCount: Schema.optionalKey(ignoreLimit),
  ignoreWindow: Schema.optionalKey(ignoreLimit),
  ignoreUserCount: Schema.optionalKey(ignoreLimit),
  ignoreUserWindow: Schema.optionalKey(ignoreLimit),
}

const eventEdgeSchema = Schema.Struct({
  eventId: EventIdSchema,
  release: Schema.OptionFromNullOr(Schema.String),
  timestamp: TimestampSchema,
})

export const issuesGroup = HttpApiGroup.make("issues")
  .add(
    HttpApiEndpoint.get("listIssues", "/issues", {
      params: ProjectParamsSchema,
      query: Schema.Struct({
        status: Schema.optionalKey(IssueStatusSchema),
        ...eventFilterFields,
        search: Schema.optionalKey(Schema.String),
        level: Schema.optionalKey(LevelSchema),
        environments: Schema.optionalKey(Schema.Array(Schema.String).check(Schema.isMaxLength(50))),
        sort: Schema.optionalKey(IssueSortSchema),
        trend: Schema.optionalKey(IssueTrendRangeSchema),
        ...pageQueryFields,
      }).check(validEventRange),
      success: paginated("issues", IssueSchema),
    }),
    HttpApiEndpoint.get("getIssue", "/issues/:issueId", {
      params: IssueParamsSchema,
      query: Schema.Struct({
        ...eventFilterFields,
        trend: Schema.optionalKey(IssueTrendRangeSchema),
      }).check(validEventRange),
      success: IssueSchema,
    }),
    HttpApiEndpoint.get("listIssueTags", "/issues/:issueId/tags", {
      params: IssueParamsSchema,
      query: Schema.Struct({
        ...eventFilterFields,
        key: Schema.optionalKey(Schema.String),
        search: Schema.optionalKey(Schema.String),
        sort: Schema.optionalKey(IssueTagSortSchema),
        limit: Schema.optionalKey(PageLimitSchema),
        offset: Schema.optionalKey(
          Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 10_000 })),
        ),
      }).check(validEventRange),
      success: IssueTagsSchema,
    }),
    HttpApiEndpoint.patch("setIssueStatus", "/issues/:issueId", {
      params: IssueParamsSchema,
      payload: Schema.Struct({
        status: IssueStatusSchema,
        resolvedInNextRelease: Schema.optionalKey(Schema.Boolean),
        ...issueIgnoreFields,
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
      payload: Schema.Struct({ issueIds, status: IssueStatusSchema, ...issueIgnoreFields }),
      success: UpdatedSchema,
    }),
    HttpApiEndpoint.patch("setIssuesPriority", "/issue-batch/priority", {
      params: ProjectParamsSchema,
      payload: Schema.Struct({ issueIds, priority: IssuePrioritySchema }),
      success: UpdatedSchema,
    }),
    HttpApiEndpoint.get("selectIssueEvent", "/issues/:issueId/event", {
      params: IssueParamsSchema,
      query: Schema.Struct({
        ...eventFilterFields,
        ...eventSearchFields,
        eventId: Schema.optionalKey(EventIdSchema),
      }).check(validEventRange),
      success: Schema.Struct({
        first: Schema.OptionFromNullOr(eventEdgeSchema),
        latest: Schema.OptionFromNullOr(eventEdgeSchema),
        selected: Schema.OptionFromNullOr(StoredEventSchema),
        previous: Schema.OptionFromNullOr(EventIdSchema),
        next: Schema.OptionFromNullOr(EventIdSchema),
      }),
    }),
    HttpApiEndpoint.post("mergeIssues", "/issue-batch/merge", {
      params: ProjectParamsSchema,
      payload: Schema.Struct({
        issueIds: Schema.Array(IssueIdSchema).check(Schema.isBetweenLength(2, PAGE_LIMIT_MAX)),
      }),
      success: IssueMergeResultSchema,
    }),
    HttpApiEndpoint.get("listMergedIssues", "/issues/:issueId/merges", {
      params: IssueParamsSchema,
      success: Schema.Struct({ merged: Schema.Array(MergedIssueSchema) }),
    }),
    HttpApiEndpoint.post("unmergeIssue", "/issues/:issueId/unmerge", {
      params: IssueParamsSchema,
      payload: Schema.Struct({ mergedIssueId: IssueIdSchema }),
      success: IssueSchema,
    }),
    HttpApiEndpoint.get("listIssueActivity", "/issues/:issueId/activity", {
      params: IssueParamsSchema,
      query: Schema.Struct({
        limit: Schema.optionalKey(PageLimitSchema),
        cursor: Schema.optionalKey(IssueActivityCursorSchema),
      }),
      success: Schema.Struct({
        activities: Schema.Array(RecordedActionSchema),
        nextCursor: Schema.OptionFromNullOr(IssueActivityCursorSchema),
      }),
    }),
    HttpApiEndpoint.get("listIssueOccurrences", "/issues/:issueId/occurrences", {
      params: IssueParamsSchema,
      query: Schema.Struct({
        ...eventFilterFields,
        ...pageQueryFields,
      }).check(validEventRange),
      success: paginated("occurrences", IssueOccurrenceSchema),
    }),
    HttpApiEndpoint.get("listIssueAttachments", "/issues/:issueId/attachments", {
      params: IssueParamsSchema,
      query: Schema.Struct({ ...pageQueryFields }),
      success: Schema.Struct({
        ...paginated("attachments", EventAttachmentSchema).fields,
        total: Schema.Int,
      }),
    }),
    HttpApiEndpoint.get("listIssueFeedback", "/issues/:issueId/feedback", {
      params: IssueParamsSchema,
      query: Schema.Struct({ ...pageQueryFields }),
      success: Schema.Struct({
        ...paginated("feedback", UserFeedbackSchema).fields,
        total: Schema.Int,
      }),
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
        search: Schema.optionalKey(Schema.String),
        limit: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 50 }))),
      }),
      success: Schema.Struct({
        values: Schema.Array(Schema.Struct({ value: Schema.String, count: Schema.Int })),
      }),
    }),
    HttpApiEndpoint.get("getIssueTagKeys", "/issue-tag-keys", {
      params: ProjectParamsSchema,
      query: Schema.Struct({
        search: Schema.optionalKey(Schema.String),
        limit: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 50 }))),
      }),
      success: Schema.Struct({
        keys: Schema.Array(Schema.Struct({ value: Schema.String, count: Schema.Int })),
      }),
    }),
  )
  .prefix("/api/:projectId")
  .middleware(Authorization)
