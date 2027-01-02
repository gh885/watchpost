import {
  LevelSchema,
  LocationSchema,
  PerformanceProblemEvidenceDataSchema,
  PerformanceProblemEvidenceDisplaySchema,
} from "@watchpost/events"
import { decodeRow, decodeRows, epochOf, epochOfNullable, epochSeconds } from "@watchpost/postgres"
import {
  createInsertSchema,
  createSelectSchema,
  createUpdateSchema,
} from "drizzle-orm/effect-schema"
import { Schema } from "effect"

import {
  GroupHashIdSchema,
  IssueIgnoreStateSchema,
  IssueOccurrenceSchema,
  IssuePrioritySchema,
  IssueRangeSchema,
  IssueSchema,
  IssueSortSchema,
  IssueTrendRangeSchema,
  IssueViewSchema,
  IssueViewStatusSchema,
  SavedIssueViewSchema,
} from "./model.ts"
import { groupHashes, issueOccurrences, issues, savedIssueViews } from "./schema.ts"

export const issueProjection = {
  id: issues.id,
  project_id: issues.projectId,
  type: issues.type,
  issue_category: issues.issueCategory,
  issue_type: issues.issueType,
  title: issues.title,
  location: issues.location,
  level: issues.level,
  status: issues.status,
  priority: issues.priority,
  ignore_until: epochOfNullable(issues.ignoreUntil),
  ignore_count: issues.ignoreCount,
  ignore_window: issues.ignoreWindow,
  ignore_user_count: issues.ignoreUserCount,
  ignore_user_window: issues.ignoreUserWindow,
  assignee_id: issues.assigneeId,
  count: issues.count,
  first_seen: epochOf(issues.firstSeen),
  last_seen: epochOf(issues.lastSeen),
}

export const issueOccurrenceProjection = {
  id: issueOccurrences.id,
  project_id: issueOccurrences.projectId,
  issue_id: issueOccurrences.issueId,
  event_id: issueOccurrences.eventId,
  trace_id: issueOccurrences.traceId,
  issue_type: issueOccurrences.issueType,
  subtitle: issueOccurrences.subtitle,
  evidence_data: issueOccurrences.evidenceData,
  evidence_display: issueOccurrences.evidenceDisplay,
  environment: issueOccurrences.environment,
  release: issueOccurrences.release,
  timestamp: epochOf(issueOccurrences.timestamp),
  received_at: epochOf(issueOccurrences.receivedAt),
}

export const savedIssueViewProjection = {
  id: savedIssueViews.id,
  project_id: savedIssueViews.projectId,
  owner_id: savedIssueViews.ownerId,
  name: savedIssueViews.name,
  query: savedIssueViews.query,
  sort: savedIssueViews.sort,
  range: savedIssueViews.range,
  environment: savedIssueViews.environment,
  status: savedIssueViews.status,
  view: savedIssueViews.view,
  trend: savedIssueViews.trend,
  start: savedIssueViews.start,
  end: savedIssueViews.end,
}

export const encodeIssueInsert = Schema.encodeEffect(
  createInsertSchema(issues, {
    location: Schema.optionalKey(Schema.OptionFromNullOr(LocationSchema)),
    level: Schema.optionalKey(Schema.OptionFromNullOr(LevelSchema)),
    ignoreState: Schema.optionalKey(Schema.OptionFromNullOr(IssueIgnoreStateSchema)),
    firstSeen: () => epochSeconds,
    lastSeen: () => epochSeconds,
  }),
)

export const encodeIssueUpdate = Schema.encodeEffect(
  createUpdateSchema(issues, {
    priority: () => IssuePrioritySchema,
    location: () => LocationSchema,
    assigneeId: Schema.optionalKey(Schema.OptionFromNullOr(Schema.String)),
    ignoreState: Schema.optionalKey(Schema.OptionFromNullOr(IssueIgnoreStateSchema)),
  }),
)

const viewRefinements = {
  sort: Schema.optionalKey(Schema.OptionFromNullOr(IssueSortSchema)),
  range: Schema.optionalKey(Schema.OptionFromNullOr(IssueRangeSchema)),
  environment: Schema.optionalKey(Schema.OptionFromNullOr(Schema.String)),
  status: Schema.optionalKey(Schema.OptionFromNullOr(IssueViewStatusSchema)),
  view: Schema.optionalKey(Schema.OptionFromNullOr(IssueViewSchema)),
  trend: Schema.optionalKey(Schema.OptionFromNullOr(IssueTrendRangeSchema)),
  start: Schema.optionalKey(Schema.OptionFromNullOr(Schema.Int)),
  end: Schema.optionalKey(Schema.OptionFromNullOr(Schema.Int)),
}

export const encodeSavedIssueViewInsert = Schema.encodeEffect(
  createInsertSchema(savedIssueViews, viewRefinements),
)

export const encodeSavedIssueViewUpdate = Schema.encodeEffect(
  createUpdateSchema(savedIssueViews, viewRefinements),
)

export const encodeIssueOccurrenceInsert = Schema.encodeEffect(
  createInsertSchema(issueOccurrences, {
    evidenceData: () => PerformanceProblemEvidenceDataSchema,
    evidenceDisplay: () => Schema.Array(PerformanceProblemEvidenceDisplaySchema),
    environment: Schema.optionalKey(Schema.OptionFromNullOr(Schema.String)),
    release: Schema.optionalKey(Schema.OptionFromNullOr(Schema.String)),
    userKey: Schema.optionalKey(Schema.OptionFromNullOr(Schema.String)),
    timestamp: () => epochSeconds,
    receivedAt: () => epochSeconds,
  }),
)

export const decodeIssue = decodeRow(IssueSchema)
export const decodeIssueOccurrences = decodeRows(IssueOccurrenceSchema)
export const decodeSavedIssueView = decodeRow(SavedIssueViewSchema)
export const decodeSavedIssueViews = decodeRows(SavedIssueViewSchema)
export const decodeGroupHash = decodeRow(
  createSelectSchema(groupHashes, { id: () => GroupHashIdSchema }),
)
