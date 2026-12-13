import {
  EVENT_TYPE_VALUES,
  LEVEL_VALUES,
  LevelSchema,
  LocationSchema,
  type Location,
} from "@watchpost/events/interfaces"

import { epochSeconds, atDecode } from "@watchpost/postgres"
import { sql } from "drizzle-orm"
import {
  createInsertSchema,
  createSelectSchema,
  createUpdateSchema,
} from "drizzle-orm/effect-schema"
import { type Effect, Schema, SchemaGetter } from "effect"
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
  type Issue,
  IssuePrioritySchema,
  ISSUE_PRIORITY_VALUES,
  ISSUE_SORT_VALUES,
  ISSUE_STATUS_VALUES,
  ISSUE_TREND_VALUES,
  IssueSchema,
  ISSUE_VIEW_STATUS_VALUES,
  ISSUE_VIEW_VALUES,
  IssueRangeSchema,
  IssueSortSchema,
  IssueTrendRangeSchema,
  IssueViewSchema,
  IssueViewStatusSchema,
  SavedIssueViewSchema,
  StatusActivitySchema,
} from "../model.ts"
import type { IssueError } from "../issue-store.ts"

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

export const GROUP_RESOLUTION_VALUES = ["in_next_release", "in_release"] as const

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

const issueColumns = createSelectSchema(issues, {
  location: () => LocationSchema,
  count: (column) => column.check(Schema.isGreaterThanOrEqualTo(0)),
  firstSeen: () => epochSeconds,
  lastSeen: () => epochSeconds,
})

const issueRow = Schema.Struct({
  id: issueColumns.fields.id,
  projectId: issueColumns.fields.projectId,
  type: issueColumns.fields.type,
  title: issueColumns.fields.title,
  location: issueColumns.fields.location,
  level: issueColumns.fields.level,
  status: issueColumns.fields.status,
  priority: issueColumns.fields.priority,
  assigneeId: issueColumns.fields.assigneeId,
  count: issueColumns.fields.count,
  firstSeen: issueColumns.fields.firstSeen,
  lastSeen: issueColumns.fields.lastSeen,
  user_count: Schema.optional(Schema.Int),
  period_count: Schema.optional(Schema.Int),
  period_user_count: Schema.optional(Schema.Int),
  trend: Schema.optional(Schema.Array(Schema.Int)),
  trend_start: Schema.optional(Schema.Finite),
  trend_interval: Schema.optional(Schema.Finite),
})

type IssueRow = typeof issueRow.Type

const issueCodec = issueRow.pipe(
  Schema.decodeTo(IssueSchema, {
    decode: SchemaGetter.transform((row: IssueRow): typeof IssueSchema.Encoded => ({
      id: row.id,
      project_id: row.projectId,
      type: row.type,
      title: row.title,
      location: row.location,
      level: row.level,
      status: row.status,
      priority: row.priority,
      assignee_id: row.assigneeId,
      count: row.count,
      user_count: row.user_count ?? null,
      period_count: row.period_count ?? null,
      period_user_count: row.period_user_count ?? null,
      trend: row.trend ?? null,
      trend_start: row.trend_start ?? null,
      trend_interval: row.trend_interval ?? null,
      first_seen: row.firstSeen,
      last_seen: row.lastSeen,
    })),
    encode: SchemaGetter.transform((issue: typeof IssueSchema.Encoded): IssueRow => ({
      id: issue.id,
      projectId: issue.project_id,
      type: issue.type,
      title: issue.title,
      location: issue.location,
      level: issue.level,
      status: issue.status,
      priority: issue.priority,
      assigneeId: issue.assignee_id,
      count: issue.count,
      user_count: issue.user_count ?? undefined,
      period_count: issue.period_count ?? undefined,
      period_user_count: issue.period_user_count ?? undefined,
      trend: issue.trend ?? undefined,
      trend_start: issue.trend_start ?? undefined,
      trend_interval: issue.trend_interval ?? undefined,
      firstSeen: issue.first_seen,
      lastSeen: issue.last_seen,
    })),
  }),
)

const issueInsert = createInsertSchema(issues, {
  location: () => Schema.OptionFromNullOr(LocationSchema),
  level: () => Schema.OptionFromNullOr(LevelSchema),
  firstSeen: () => epochSeconds,
  lastSeen: () => epochSeconds,
})

const issueUpdate = createUpdateSchema(issues, {
  priority: () => IssuePrioritySchema,
  location: () => LocationSchema,
  assigneeId: () => Schema.OptionFromNullOr(Schema.String),
})

export const encodeIssueInsert = Schema.encodeEffect(issueInsert)

export const encodeIssueUpdate = Schema.encodeEffect(issueUpdate)

export const decodeIssue = (row: unknown): Effect.Effect<Issue, IssueError> =>
  Schema.decodeUnknownEffect(issueCodec)(row).pipe(atDecode)

const savedIssueViewColumns = createSelectSchema(savedIssueViews, {
  range: () => IssueRangeSchema,
})

const savedIssueViewRow = Schema.Struct({
  id: savedIssueViewColumns.fields.id,
  projectId: savedIssueViewColumns.fields.projectId,
  ownerId: savedIssueViewColumns.fields.ownerId,
  name: savedIssueViewColumns.fields.name,
  query: savedIssueViewColumns.fields.query,
  sort: savedIssueViewColumns.fields.sort,
  range: savedIssueViewColumns.fields.range,
  environment: savedIssueViewColumns.fields.environment,
  status: savedIssueViewColumns.fields.status,
  view: savedIssueViewColumns.fields.view,
  trend: savedIssueViewColumns.fields.trend,
  start: savedIssueViewColumns.fields.start,
  end: savedIssueViewColumns.fields.end,
})

const savedIssueViewCodec = savedIssueViewRow.pipe(
  Schema.decodeTo(SavedIssueViewSchema, {
    decode: SchemaGetter.transform(
      (row: typeof savedIssueViewRow.Type): typeof SavedIssueViewSchema.Encoded => ({
        id: row.id,
        project_id: row.projectId,
        owner_id: row.ownerId,
        name: row.name,
        query: row.query,
        sort: row.sort,
        range: row.range,
        environment: row.environment,
        status: row.status,
        view: row.view,
        trend: row.trend,
        start: row.start,
        end: row.end,
      }),
    ),
    encode: SchemaGetter.transform(
      (view: typeof SavedIssueViewSchema.Encoded): typeof savedIssueViewRow.Type => ({
        id: view.id,
        projectId: view.project_id,
        ownerId: view.owner_id,
        name: view.name,
        query: view.query,
        sort: view.sort,
        range: view.range,
        environment: view.environment,
        status: view.status,
        view: view.view,
        trend: view.trend,
        start: view.start,
        end: view.end,
      }),
    ),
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

export const decodeSavedIssueView = (row: unknown) =>
  Schema.decodeUnknownEffect(savedIssueViewCodec)(row).pipe(atDecode)

const issueActivityColumns = createSelectSchema(issueActivities, {
  createdAt: () => epochSeconds,
})

const statusActivityColumns = Schema.Struct({
  id: issueActivityColumns.fields.id,
  actorId: issueActivityColumns.fields.actorId,
  previousStatus: issueActivityColumns.fields.previousStatus,
  status: issueActivityColumns.fields.status,
  createdAt: issueActivityColumns.fields.createdAt,
})

const statusActivityCodec = statusActivityColumns.pipe(
  Schema.decodeTo(StatusActivitySchema, {
    decode: SchemaGetter.transform((row: typeof statusActivityColumns.Type) => ({
      id: row.id,
      actorId: row.actorId,
      previousStatus: row.previousStatus,
      status: row.status,
      timestamp: row.createdAt,
    })),
    encode: SchemaGetter.transform(
      (activity: typeof StatusActivitySchema.Encoded): typeof statusActivityColumns.Type => ({
        id: activity.id,
        actorId: activity.actorId,
        previousStatus: activity.previousStatus,
        status: activity.status,
        createdAt: activity.timestamp,
      }),
    ),
  }),
)

export const decodeStatusActivity = (row: unknown) =>
  Schema.decodeUnknownEffect(statusActivityCodec)(row).pipe(atDecode)

const groupHashColumns = createSelectSchema(groupHashes)

export const decodeGroupHash = (row: unknown) =>
  Schema.decodeUnknownEffect(groupHashColumns)(row).pipe(atDecode)
