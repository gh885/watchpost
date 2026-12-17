import {
  EVENT_TYPE_VALUES,
  LEVEL_VALUES,
  LevelSchema,
  LocationSchema,
  type Location,
} from "@watchpost/events/interfaces"
import { decodeRow, decodeRows, epochOf, epochOfNullable, epochSeconds } from "@watchpost/postgres"
import { sql } from "drizzle-orm"
import {
  createInsertSchema,
  createSelectSchema,
  createUpdateSchema,
} from "drizzle-orm/effect-schema"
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
import { Schema } from "effect"

import {
  type IssueIgnoreState,
  type MergeHash,
  type MergeRelease,
  type MergeSnapshot,
  ISSUE_PRIORITY_VALUES,
  ISSUE_SORT_VALUES,
  ISSUE_STATUS_VALUES,
  ISSUE_TREND_VALUES,
  ISSUE_VIEW_STATUS_VALUES,
  ISSUE_VIEW_VALUES,
  IssueIgnoreStateSchema,
  IssuePrioritySchema,
  IssueRangeSchema,
  IssueSchema,
  IssueSortSchema,
  IssueTrendRangeSchema,
  IssueViewSchema,
  IssueViewStatusSchema,
  SavedIssueViewSchema,
  StatusActivitySchema,
} from "./model.ts"

export const issues = snakeCase.table(
  "issues",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: text().notNull(),
    type: text({ enum: EVENT_TYPE_VALUES }).notNull(),
    title: text().notNull(),
    location: jsonb().$type<Location>(),
    level: text({ enum: LEVEL_VALUES }),
    status: text({ enum: ISSUE_STATUS_VALUES }).notNull().default("unresolved"),
    priority: text({ enum: ISSUE_PRIORITY_VALUES }).notNull().default("medium"),
    ignoreUntil: timestamp({ withTimezone: true }),
    ignoreCount: integer(),
    ignoreWindow: integer(),
    ignoreUserCount: integer(),
    ignoreUserWindow: integer(),
    ignoreState: jsonb().$type<IssueIgnoreState>(),
    assigneeId: text(),
    count: integer().notNull().default(1),
    firstSeen: timestamp({ withTimezone: true }).notNull(),
    lastSeen: timestamp({ withTimezone: true }).notNull(),
    representativeEventId: text().notNull(),
  },
  (table) => [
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
    check(
      "issues_status_check",
      sql`${table.status} in (${sql
        .join(
          ISSUE_STATUS_VALUES.map((value) => sql`${value}`),
          sql`, `,
        )
        .inlineParams()})`,
    ),
    check(
      "issues_priority_check",
      sql`${table.priority} in (${sql
        .join(
          ISSUE_PRIORITY_VALUES.map((value) => sql`${value}`),
          sql`, `,
        )
        .inlineParams()})`,
    ),
    check("issues_count_check", sql`${table.count} >= 0`),
    check(
      "issues_ignore_check",
      sql`(${table.ignoreCount} is null or ${table.ignoreCount} > 0)
        and (${table.ignoreWindow} is null or ${table.ignoreWindow} > 0)
        and (${table.ignoreUserCount} is null or ${table.ignoreUserCount} > 0)
        and (${table.ignoreUserWindow} is null or ${table.ignoreUserWindow} > 0)`,
    ),
    check("issues_seen_order_check", sql`${table.firstSeen} <= ${table.lastSeen}`),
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

export const issueActivities = snakeCase.table(
  "issue_activities",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: text().notNull(),
    issueId: uuid()
      .notNull()
      .references(() => issues.id, { onDelete: "cascade" }),
    actorId: text(),
    previousStatus: text({ enum: ISSUE_STATUS_VALUES }).notNull(),
    status: text({ enum: ISSUE_STATUS_VALUES }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("issue_activities_issue_idx").on(
      table.projectId,
      table.issueId,
      table.createdAt,
      table.id,
    ),
  ],
)

const GROUP_RESOLUTION_VALUES = ["in_next_release", "in_release"] as const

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

export const issueMerges = snakeCase.table(
  "issue_merges",
  {
    childIssueId: uuid().primaryKey(),
    projectId: text().notNull(),
    parentIssueId: uuid()
      .notNull()
      .references(() => issues.id, { onDelete: "cascade" }),
    hashes: jsonb().$type<readonly MergeHash[]>().notNull(),
    snapshot: jsonb().$type<MergeSnapshot>().notNull(),
    releases: jsonb().$type<readonly MergeRelease[]>().notNull(),
    actorId: text(),
    mergedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("issue_merges_parent_idx").on(table.parentIssueId, table.mergedAt.desc())],
)

export const issueRedirects = snakeCase.table(
  "issue_redirects",
  {
    previousIssueId: uuid().primaryKey(),
    projectId: text().notNull(),
    issueId: uuid()
      .notNull()
      .references(() => issues.id, { onDelete: "cascade" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("issue_redirects_issue_idx").on(table.issueId)],
)

export const groupReleases = snakeCase.table(
  "group_releases",
  {
    issueId: uuid()
      .notNull()
      .references(() => issues.id, { onDelete: "cascade" }),
    releaseId: uuid().notNull(),
    environment: text().notNull().default(""),
    firstSeen: timestamp({ withTimezone: true }).notNull(),
    lastSeen: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.issueId, table.releaseId, table.environment] }),
    index("group_releases_release_issue_idx").on(table.releaseId, table.issueId),
    index("group_releases_issue_last_seen_idx").on(table.issueId, table.lastSeen.desc()),
  ],
)

export const issueProjection = {
  id: issues.id,
  project_id: issues.projectId,
  type: issues.type,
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
    location: () => Schema.OptionFromNullOr(LocationSchema),
    level: () => Schema.OptionFromNullOr(LevelSchema),
    ignoreState: () => Schema.OptionFromNullOr(IssueIgnoreStateSchema),
    firstSeen: () => epochSeconds,
    lastSeen: () => epochSeconds,
  }),
)

export const encodeIssueUpdate = Schema.encodeEffect(
  createUpdateSchema(issues, {
    priority: () => IssuePrioritySchema,
    location: () => LocationSchema,
    assigneeId: () => Schema.OptionFromNullOr(Schema.String),
    ignoreState: () => Schema.OptionFromNullOr(IssueIgnoreStateSchema),
  }),
)

const viewRefinements = {
  sort: () => Schema.OptionFromNullOr(IssueSortSchema),
  range: () => Schema.OptionFromNullOr(IssueRangeSchema),
  environment: () => Schema.OptionFromNullOr(Schema.String),
  status: () => Schema.OptionFromNullOr(IssueViewStatusSchema),
  view: () => Schema.OptionFromNullOr(IssueViewSchema),
  trend: () => Schema.OptionFromNullOr(IssueTrendRangeSchema),
  start: () => Schema.OptionFromNullOr(Schema.Int),
  end: () => Schema.OptionFromNullOr(Schema.Int),
}

export const encodeSavedIssueViewInsert = Schema.encodeEffect(
  createInsertSchema(savedIssueViews, viewRefinements),
)

export const encodeSavedIssueViewUpdate = Schema.encodeEffect(
  createUpdateSchema(savedIssueViews, viewRefinements),
)

export const decodeIssue = decodeRow(IssueSchema)
export const decodeSavedIssueView = decodeRow(SavedIssueViewSchema)
export const decodeSavedIssueViews = decodeRows(SavedIssueViewSchema)
export const decodeStatusActivities = decodeRows(StatusActivitySchema)
export const decodeGroupHash = decodeRow(createSelectSchema(groupHashes))
