import type { alertsGroup } from "./groups/alerts.ts"
import type { EndpointArgs } from "./groups/endpoint.ts"
import type { eventsGroup } from "./groups/events.ts"
import type { issuesGroup } from "./groups/issues.ts"
import type { projectsGroup } from "./groups/projects.ts"
import type { tokensGroup } from "./groups/tokens.ts"

export { api } from "./api.ts"
export { Authorization, CurrentActor, CurrentProject, CurrentScopes } from "./authorization.ts"
export {
  InvalidEnvelope,
  InvalidPayload,
  PayloadTooLarge,
  RateLimited,
  UnsupportedProtocolVersion,
} from "./problem.ts"

export {
  alertsGroup,
  type AlertHitView,
  type AlertRuleId,
  type AlertRuleView,
  type DeliveryView,
} from "./groups/alerts.ts"
export {
  ArtifactBundleSchema,
  artifactsGroup,
  type ArtifactBundle,
  type ArtifactBundleDetail,
  type ArtifactBundleFile,
} from "./groups/artifacts.ts"
export { configGroup } from "./groups/config.ts"
export { eventsGroup } from "./groups/events.ts"
export { healthGroup } from "./groups/health.ts"
export { issuesGroup } from "./groups/issues.ts"
export { type ProjectListItem } from "./groups/projects.ts"
export {
  releasesGroup,
  type IssueRelease,
  type ReleaseCommit,
  type ReleaseDeploy,
  type ReleaseFileChange,
  type ReleaseStatus,
  type ReleaseSummary,
} from "./groups/releases.ts"
export { tokensGroup } from "./groups/tokens.ts"
export {
  OrganizationUsageResponseSchema,
  ProjectUsageResponseSchema,
  usageGroup,
} from "./groups/usage.ts"

export { PAGE_LIMIT_MAX } from "./schema/pagination.ts"

export type CreateTokenArgs = EndpointArgs<typeof tokensGroup, "createToken">
export type CreateAlertRuleArgs = EndpointArgs<typeof alertsGroup, "createAlertRule">
export type ListEventsArgs = EndpointArgs<typeof eventsGroup, "listEvents">
export type GetIssueArgs = EndpointArgs<typeof issuesGroup, "getIssue">
export type ListIssuesArgs = EndpointArgs<typeof issuesGroup, "listIssues">
export type CreateProjectArgs = EndpointArgs<typeof projectsGroup, "createProject">
export type UpdateProjectArgs = EndpointArgs<typeof projectsGroup, "updateProject">

export {
  EVENT_TYPE_VALUES,
  EventIdSchema,
  LEVEL_VALUES,
  LevelSchema,
  TimestampSchema,
  type EventId,
  type Level,
} from "@watchpost/events/interfaces"
export {
  EventSummarySchema,
  StoredEventSchema,
  TraceErrorSchema,
  type EventSummary,
  type StoredEvent,
  type TraceError,
} from "@watchpost/eventstore"
export {
  ISSUE_PRIORITY_VALUES,
  ISSUE_RANGE_VALUES,
  ISSUE_SORT_VALUES,
  ISSUE_STATUS_VALUES,
  ISSUE_TAG_SORT_VALUES,
  ISSUE_TREND_VALUES,
  ISSUE_VIEW_STATUS_VALUES,
  ISSUE_VIEW_VALUES,
  IssueIdSchema,
  IssuePrioritySchema,
  IssueRangeSchema,
  IssueSchema,
  IssueSortSchema,
  IssueStatusSchema,
  IssueTagSchema,
  IssueTagSortSchema,
  IssueTagValueSchema,
  IssueTagsSchema,
  IssueTrendRangeSchema,
  IssueViewSchema,
  IssueViewStatusSchema,
  MergedIssueSchema,
  RecordedActionSchema,
  SavedIssueViewInputSchema,
  SavedIssueViewSchema,
  type Issue,
  type IssueId,
  type IssuePriority,
  type IssueRange,
  type IssueSort,
  type IssueStatus,
  type IssueTag,
  type IssueTagSort,
  type IssueTagValue,
  type IssueTags,
  type IssueTrendRange,
  type IssueView,
  type IssueViewStatus,
  type IssueAction,
  type MergedIssue,
  type RecordedAction,
  type SavedIssueView,
  type SavedIssueViewInput,
} from "@watchpost/issues"
export {
  OrganizationIdSchema,
  ProjectIdSchema,
  SlugSchema,
  TeamIdSchema,
  type OrganizationId,
  type ProjectId,
  type Slug,
  type TeamId,
} from "@watchpost/projects"
export {
  SpanIdSchema,
  TraceIdSchema,
  TraceSpanSchema,
  type SpanId,
  type TraceId,
  type TraceSpan,
} from "@watchpost/traces"
export { TraceResponseSchema, tracesGroup, type TraceResponse } from "./groups/traces.ts"
export {
  CursorSchema,
  IssueActivityCursorSchema,
  type Cursor,
  type IssueActivityCursor,
} from "@watchpost/wire"
