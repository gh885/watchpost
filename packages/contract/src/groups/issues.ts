import { EventIdSchema, LevelSchema } from "@watchpost/events/interfaces"
import {
  EventAttachmentSchema,
  EventSummarySchema,
  StoredEventSchema,
  UserFeedbackSchema,
} from "@watchpost/eventstore"
import {
  IssueIdSchema,
  IssueMergeResultSchema,
  IssueOccurrenceSchema,
  IssuePrioritySchema,
  IssueSchema,
  IssueSortSchema,
  IssueStatusSchema,
  IssueTagSortSchema,
  IssueTagSuggestionSchema,
  IssueTagsSchema,
  IssueTrendRangeSchema,
  MergedIssueSchema,
  RecordedActionSchema,
  SavedIssueViewInputSchema,
  SavedIssueViewSchema,
} from "@watchpost/issues"
import { IssueActivityCursorSchema } from "@watchpost/wire"
import { Schema, Struct } from "effect"
import { HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api"

import { Authorization, RequiredScope } from "../authorization.ts"
import { eventFilterFields, eventSearchFields, validEventRange } from "../schema/filters.ts"
import {
  DeletedSchema,
  MAX_FILTER_LIST,
  MAX_PAGE_LIMIT,
  PageLimitSchema,
  PageOffsetSchema,
  UpdatedSchema,
  pageQueryFields,
  paginated,
} from "../schema/pagination.ts"
import { IssueParamsSchema, ProjectParamsSchema, SavedViewParamsSchema } from "../schema/params.ts"

const MAX_IGNORE_LIMIT = 5_256_000
const MAX_ISSUE_TAG_SUGGESTION_LIMIT = 50
const TagSuggestionLimitSchema = Schema.optionalKey(
  Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: MAX_ISSUE_TAG_SUGGESTION_LIMIT })),
)

const issueIds = Schema.Array(IssueIdSchema).check(Schema.isBetweenLength(1, MAX_PAGE_LIMIT))

const ignoreLimit = Schema.Int.check(
  Schema.isGreaterThan(0),
  Schema.isLessThanOrEqualTo(MAX_IGNORE_LIMIT),
)
const issueIgnoreFields = {
  ignoreDuration: Schema.optionalKey(ignoreLimit),
  ignoreCount: Schema.optionalKey(ignoreLimit),
  ignoreWindow: Schema.optionalKey(ignoreLimit),
  ignoreUserCount: Schema.optionalKey(ignoreLimit),
  ignoreUserWindow: Schema.optionalKey(ignoreLimit),
}

const eventEdgeSchema = EventSummarySchema.mapFields((fields) =>
  Struct.renameKeys(Struct.pick(fields, ["event_id", "release", "timestamp"]), {
    event_id: "eventId",
  }),
)

export const issuesGroup = HttpApiGroup.make("issues")
  .add(
    HttpApiEndpoint.get("listIssues", "/issues", {
      params: ProjectParamsSchema,
      query: Schema.Struct({
        status: Schema.optionalKey(IssueStatusSchema),
        ...eventFilterFields,
        search: Schema.optionalKey(Schema.String),
        level: Schema.optionalKey(LevelSchema),
        environments: Schema.optionalKey(
          Schema.Array(Schema.String).check(Schema.isMaxLength(MAX_FILTER_LIST)),
        ),
        sort: Schema.optionalKey(IssueSortSchema),
        trend: Schema.optionalKey(IssueTrendRangeSchema),
        ...pageQueryFields,
      }).check(validEventRange),
      success: paginated("issues", IssueSchema),
    })
      .annotate(RequiredScope, "event:read")
      .annotate(OpenApi.Summary, "列出问题"),
    HttpApiEndpoint.get("getIssue", "/issues/:issueId", {
      params: IssueParamsSchema,
      query: Schema.Struct({
        ...eventFilterFields,
        trend: Schema.optionalKey(IssueTrendRangeSchema),
      }).check(validEventRange),
      success: IssueSchema,
    })
      .annotate(RequiredScope, "event:read")
      .annotate(OpenApi.Summary, "获取问题详情"),
    HttpApiEndpoint.get("listIssueTags", "/issues/:issueId/tags", {
      params: IssueParamsSchema,
      query: Schema.Struct({
        ...eventFilterFields,
        key: Schema.optionalKey(Schema.String),
        search: Schema.optionalKey(Schema.String),
        sort: Schema.optionalKey(IssueTagSortSchema),
        limit: Schema.optionalKey(PageLimitSchema),
        offset: Schema.optionalKey(PageOffsetSchema),
      }).check(validEventRange),
      success: IssueTagsSchema,
    })
      .annotate(RequiredScope, "event:read")
      .annotate(OpenApi.Summary, "列出问题标签"),
    HttpApiEndpoint.patch("setIssueStatus", "/issues/:issueId", {
      params: IssueParamsSchema,
      payload: Schema.Struct({
        status: IssueStatusSchema,
        resolvedInNextRelease: Schema.optionalKey(Schema.Boolean),
        ...issueIgnoreFields,
      }),
      success: IssueSchema,
    })
      .annotate(RequiredScope, "event:write")
      .annotate(OpenApi.Summary, "设置问题状态"),
    HttpApiEndpoint.delete("deleteIssue", "/issues/:issueId", {
      params: IssueParamsSchema,
      success: DeletedSchema,
    })
      .annotate(RequiredScope, "event:write")
      .annotate(OpenApi.Summary, "删除问题"),
    HttpApiEndpoint.patch("setIssuePriority", "/issues/:issueId/priority", {
      params: IssueParamsSchema,
      payload: Schema.Struct({ priority: IssuePrioritySchema }),
      success: IssueSchema,
    })
      .annotate(RequiredScope, "event:write")
      .annotate(OpenApi.Summary, "设置问题优先级"),
    HttpApiEndpoint.patch("setIssueAssignee", "/issues/:issueId/assignee", {
      params: IssueParamsSchema,
      payload: Schema.Struct({ assigneeId: Schema.OptionFromNullOr(Schema.String) }),
      success: IssueSchema,
    })
      .annotate(RequiredScope, "event:write")
      .annotate(OpenApi.Summary, "设置问题负责人"),
    HttpApiEndpoint.patch("setIssuesStatus", "/issue-batch/status", {
      params: ProjectParamsSchema,
      payload: Schema.Struct({ issueIds, status: IssueStatusSchema, ...issueIgnoreFields }),
      success: UpdatedSchema,
    })
      .annotate(RequiredScope, "event:write")
      .annotate(OpenApi.Summary, "批量设置问题状态"),
    HttpApiEndpoint.patch("setIssuesPriority", "/issue-batch/priority", {
      params: ProjectParamsSchema,
      payload: Schema.Struct({ issueIds, priority: IssuePrioritySchema }),
      success: UpdatedSchema,
    })
      .annotate(RequiredScope, "event:write")
      .annotate(OpenApi.Summary, "批量设置问题优先级"),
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
    })
      .annotate(RequiredScope, "event:read")
      .annotate(OpenApi.Summary, "选择问题代表事件"),
    HttpApiEndpoint.post("mergeIssues", "/issue-batch/merge", {
      params: ProjectParamsSchema,
      payload: Schema.Struct({
        issueIds: Schema.Array(IssueIdSchema).check(Schema.isBetweenLength(2, MAX_PAGE_LIMIT)),
      }),
      success: IssueMergeResultSchema,
    })
      .annotate(RequiredScope, "event:write")
      .annotate(OpenApi.Summary, "合并问题"),
    HttpApiEndpoint.get("listMergedIssues", "/issues/:issueId/merges", {
      params: IssueParamsSchema,
      success: Schema.Struct({ merged: Schema.Array(MergedIssueSchema) }),
    })
      .annotate(RequiredScope, "event:read")
      .annotate(OpenApi.Summary, "列出已合并问题"),
    HttpApiEndpoint.post("unmergeIssue", "/issues/:issueId/unmerge", {
      params: IssueParamsSchema,
      payload: Schema.Struct({ mergedIssueId: IssueIdSchema }),
      success: IssueSchema,
    })
      .annotate(RequiredScope, "event:write")
      .annotate(OpenApi.Summary, "取消问题合并"),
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
    })
      .annotate(RequiredScope, "event:read")
      .annotate(OpenApi.Summary, "列出问题活动"),
    HttpApiEndpoint.get("listIssueOccurrences", "/issues/:issueId/occurrences", {
      params: IssueParamsSchema,
      query: Schema.Struct({
        ...eventFilterFields,
        ...pageQueryFields,
      }).check(validEventRange),
      success: paginated("occurrences", IssueOccurrenceSchema),
    })
      .annotate(RequiredScope, "event:read")
      .annotate(OpenApi.Summary, "列出性能问题出现记录"),
    HttpApiEndpoint.get("listIssueAttachments", "/issues/:issueId/attachments", {
      params: IssueParamsSchema,
      query: Schema.Struct({ ...pageQueryFields }),
      success: Schema.Struct({
        ...paginated("attachments", EventAttachmentSchema).fields,
        total: Schema.Int,
      }),
    })
      .annotate(RequiredScope, "event:read")
      .annotate(OpenApi.Summary, "列出问题附件"),
    HttpApiEndpoint.get("listIssueFeedback", "/issues/:issueId/feedback", {
      params: IssueParamsSchema,
      query: Schema.Struct({ ...pageQueryFields }),
      success: Schema.Struct({
        ...paginated("feedback", UserFeedbackSchema).fields,
        total: Schema.Int,
      }),
    })
      .annotate(RequiredScope, "event:read")
      .annotate(OpenApi.Summary, "列出问题用户反馈"),
    HttpApiEndpoint.get("listSavedViews", "/issue-views", {
      params: ProjectParamsSchema,
      success: Schema.Struct({ views: Schema.Array(SavedIssueViewSchema) }),
    })
      .annotate(RequiredScope, "event:read")
      .annotate(OpenApi.Summary, "列出保存的视图"),
    HttpApiEndpoint.post("createSavedView", "/issue-views", {
      params: ProjectParamsSchema,
      payload: SavedIssueViewInputSchema,
      success: SavedIssueViewSchema,
    })
      .annotate(RequiredScope, "event:write")
      .annotate(OpenApi.Summary, "创建保存的视图"),
    HttpApiEndpoint.patch("updateSavedView", "/issue-views/:viewId", {
      params: SavedViewParamsSchema,
      payload: SavedIssueViewInputSchema,
      success: SavedIssueViewSchema,
    })
      .annotate(RequiredScope, "event:write")
      .annotate(OpenApi.Summary, "更新保存的视图"),
    HttpApiEndpoint.delete("deleteSavedView", "/issue-views/:viewId", {
      params: SavedViewParamsSchema,
      success: DeletedSchema,
    })
      .annotate(RequiredScope, "event:write")
      .annotate(OpenApi.Summary, "删除保存的视图"),
    HttpApiEndpoint.get("getIssueTagValues", "/issue-tag-values", {
      params: ProjectParamsSchema,
      query: Schema.Struct({
        key: Schema.String,
        search: Schema.optionalKey(Schema.String),
        limit: TagSuggestionLimitSchema,
      }),
      success: Schema.Struct({
        values: Schema.Array(IssueTagSuggestionSchema),
      }),
    })
      .annotate(RequiredScope, "event:read")
      .annotate(OpenApi.Summary, "获取标签值建议"),
    HttpApiEndpoint.get("getIssueTagKeys", "/issue-tag-keys", {
      params: ProjectParamsSchema,
      query: Schema.Struct({
        search: Schema.optionalKey(Schema.String),
        limit: TagSuggestionLimitSchema,
      }),
      success: Schema.Struct({
        keys: Schema.Array(IssueTagSuggestionSchema),
      }),
    })
      .annotate(RequiredScope, "event:read")
      .annotate(OpenApi.Summary, "获取标签键建议"),
  )
  .prefix("/api/:projectId")
  .middleware(Authorization)
  .annotate(OpenApi.Title, "问题")
  .annotate(OpenApi.Description, "错误与性能问题、分诊、活动与保存视图")
