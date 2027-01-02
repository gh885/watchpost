import {
  EVENT_TYPE_VALUES,
  LEVEL_VALUES,
  PERFORMANCE_PROBLEM_TYPE_VALUES,
  type Location,
  type PerformanceProblemEvidenceData,
  type PerformanceProblemEvidenceDisplay,
} from "@watchpost/events"
import { enumCheck } from "@watchpost/postgres"
import { sql } from "drizzle-orm"
import {
  check,
  index,
  integer,
  jsonb,
  primaryKey,
  snakeCase,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

import {
  type IssueIgnoreState,
  type MergeSnapshot,
  GROUP_RESOLUTION_VALUES,
  ISSUE_CATEGORY_VALUES,
  ISSUE_PRIORITY_VALUES,
  ISSUE_SORT_VALUES,
  ISSUE_STATUS_VALUES,
  ISSUE_TREND_VALUES,
  ISSUE_TYPE_VALUES,
  ISSUE_VIEW_STATUS_VALUES,
  ISSUE_VIEW_VALUES,
} from "./model.ts"
import { issueSearchText } from "./search-text.ts"

const lifetimeColumns = () => ({
  title: text().notNull(),
  location: jsonb().$type<Location>(),
  level: text({ enum: LEVEL_VALUES }),
  count: integer().notNull().default(1),
  firstSeen: timestamp({ withTimezone: true }).notNull(),
  lastSeen: timestamp({ withTimezone: true }).notNull(),
  representativeEventId: text().notNull(),
})

export const issues = snakeCase.table(
  "issues",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: text().notNull(),
    type: text({ enum: EVENT_TYPE_VALUES }).notNull(),
    issueCategory: text({ enum: ISSUE_CATEGORY_VALUES }).notNull().default("error"),
    issueType: text({ enum: ISSUE_TYPE_VALUES }).notNull().default("error"),
    ...lifetimeColumns(),
    resolvedAt: timestamp({ withTimezone: true }),
    status: text({ enum: ISSUE_STATUS_VALUES }).notNull().default("unresolved"),
    priority: text({ enum: ISSUE_PRIORITY_VALUES }).notNull().default("medium"),
    ignoreUntil: timestamp({ withTimezone: true }),
    ignoreCount: integer(),
    ignoreWindow: integer(),
    ignoreUserCount: integer(),
    ignoreUserWindow: integer(),
    ignoreState: jsonb().$type<IssueIgnoreState>(),
    assigneeId: text(),
  },
  (table) => [
    index("issues_search_text_trgm_idx").using(
      "gin",
      sql`(${issueSearchText(table)}) gin_trgm_ops`,
    ),
    index("issues_project_last_seen_idx").on(
      table.projectId,
      table.lastSeen.desc(),
      table.id.desc(),
    ),
    index("issues_project_first_seen_idx").on(
      table.projectId,
      table.firstSeen.desc(),
      table.id.desc(),
    ),
    index("issues_project_assignee_idx").on(table.projectId, table.assigneeId),
    index("issues_ignore_until_idx")
      .on(table.ignoreUntil)
      .where(sql`${table.ignoreUntil} is not null`),
    index("issues_project_status_last_seen_idx").on(
      table.projectId,
      table.status,
      table.lastSeen.desc(),
      table.id.desc(),
    ),
    enumCheck("issues_status_check", table.status, ISSUE_STATUS_VALUES),
    enumCheck("issues_priority_check", table.priority, ISSUE_PRIORITY_VALUES),
    check("issues_count_check", sql`${table.count} >= 0`),
    check(
      "issues_ignore_check",
      sql`(${table.ignoreCount} is null or ${table.ignoreCount} > 0)
        and (${table.ignoreWindow} is null or ${table.ignoreWindow} > 0)
        and (${table.ignoreUserCount} is null or ${table.ignoreUserCount} > 0)
        and (${table.ignoreUserWindow} is null or ${table.ignoreUserWindow} > 0)`,
    ),
    enumCheck("issues_category_check", table.issueCategory, ISSUE_CATEGORY_VALUES),
    enumCheck("issues_type_check", table.issueType, ISSUE_TYPE_VALUES),
    check("issues_seen_order_check", sql`${table.firstSeen} <= ${table.lastSeen}`),
  ],
)

export const issueOccurrences = snakeCase.table(
  "issue_occurrences",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: text().notNull(),
    issueId: uuid()
      .notNull()
      .references(() => issues.id, { onDelete: "cascade" }),
    eventId: text().notNull(),
    traceId: text().notNull(),
    issueType: text({ enum: PERFORMANCE_PROBLEM_TYPE_VALUES }).notNull(),
    subtitle: text().notNull(),
    evidenceData: jsonb().$type<PerformanceProblemEvidenceData>().notNull(),
    evidenceDisplay: jsonb().$type<readonly PerformanceProblemEvidenceDisplay[]>().notNull(),
    environment: text(),
    release: text(),
    userKey: text(),
    timestamp: timestamp({ withTimezone: true }).notNull(),
    receivedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("issue_occurrences_project_issue_event_idx").on(
      table.projectId,
      table.issueId,
      table.eventId,
    ),
    index("issue_occurrences_project_issue_timestamp_idx").on(
      table.projectId,
      table.issueId,
      table.timestamp.desc(),
      table.id.desc(),
    ),
    index("issue_occurrences_received_at_idx").on(table.receivedAt),
    index("issue_occurrences_project_trace_id_idx").on(table.projectId, table.traceId),
    index("issue_occurrences_project_issue_user_key_idx").on(
      table.projectId,
      table.issueId,
      table.userKey,
    ),
    index("issue_occurrences_project_env_timestamp_idx").on(
      table.projectId,
      table.environment,
      table.timestamp,
    ),
  ],
)

export const savedIssueViews = snakeCase.table(
  "saved_issue_views",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: text().notNull(),
    ownerId: text().notNull(),
    name: text().notNull(),
    query: text().notNull(),
    sort: text({ enum: ISSUE_SORT_VALUES }),
    range: text(),
    environment: text(),
    status: text({ enum: ISSUE_VIEW_STATUS_VALUES }),
    view: text({ enum: ISSUE_VIEW_VALUES }),
    trend: text({ enum: ISSUE_TREND_VALUES }),
    start: integer(),
    end: integer(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("saved_issue_views_project_owner_idx").on(table.projectId, table.ownerId)],
)

export const groupHashes = snakeCase.table(
  "group_hashes",
  {
    id: uuid().notNull().defaultRandom().unique(),
    projectId: text().notNull(),
    strategy: text().notNull(),
    hash: text().notNull(),
    issueId: uuid().references(() => issues.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.strategy, table.hash] }),
    index("group_hashes_issue_idx").on(table.issueId),
  ],
)

export const groupResolutions = snakeCase.table(
  "group_resolutions",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: text().notNull(),
    issueId: uuid()
      .notNull()
      .references(() => issues.id, { onDelete: "cascade" }),
    type: text({ enum: GROUP_RESOLUTION_VALUES }).notNull(),
    anchorAt: timestamp({ withTimezone: true }).notNull(),
    actorId: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("group_resolutions_issue_idx").on(table.issueId)],
)

const hashReference = () => uuid().references(() => groupHashes.id, { onDelete: "cascade" })

export const groupSummaries = snakeCase.table(
  "group_summaries",
  { hashId: hashReference().primaryKey(), ...lifetimeColumns() },
  (table) => [
    check("group_summaries_count_check", sql`${table.count} > 0`),
    check("group_summaries_seen_check", sql`${table.firstSeen} <= ${table.lastSeen}`),
  ],
)

export const issueRedirects = snakeCase.table(
  "issue_redirects",
  {
    previousIssueId: uuid().primaryKey(),
    hashId: hashReference().notNull(),
    parentHashId: hashReference(),
    snapshot: jsonb().$type<MergeSnapshot>(),
    actorId: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("issue_redirects_hash_idx").on(table.hashId),
    index("issue_redirects_parent_idx").on(table.parentHashId),
    uniqueIndex("issue_redirects_active_idx")
      .on(table.hashId)
      .where(sql`${table.parentHashId} is not null`),
    check(
      "issue_redirects_merge_check",
      sql`(${table.parentHashId} is null) = (${table.snapshot} is null) and ${table.parentHashId} is distinct from ${table.hashId}`,
    ),
  ],
)

export const groupReleases = snakeCase.table(
  "group_releases",
  {
    hashId: hashReference().notNull(),
    releaseId: uuid().notNull(),
    environment: text().notNull().default(""),
    firstSeen: timestamp({ withTimezone: true }).notNull(),
    lastSeen: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.hashId, table.releaseId, table.environment] }),
    index("group_releases_release_hash_idx").on(table.releaseId, table.hashId),
  ],
)
