import {
  EVENT_TYPE_VALUES,
  LEVEL_VALUES,
  LocationSchema,
  type EventType,
  type Level,
  type Location,
  type EventId,
} from "@watchpost/events/interfaces"

import { type ProjectId } from "@watchpost/projects/model"
import { sql } from "drizzle-orm"
import { Effect, Option, Schema, SchemaGetter } from "effect"
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"
import {
  type Issue,
  type IssueId,
  IssuePrioritySchema,
  type IssuePriority,
  ISSUE_PRIORITY_VALUES,
  ISSUE_SORT_VALUES,
  type IssueStatus,
  ISSUE_STATUS_VALUES,
  ISSUE_TREND_VALUES,
  IssueSchema,
  ISSUE_VIEW_STATUS_VALUES,
  ISSUE_VIEW_VALUES,
  IssueStatusSchema,
} from "../model.ts"
import { IssueError } from "../issue-store.ts"

export const issues = pgTable(
  "issues",
  {
    id: uuid("id").$type<IssueId>().primaryKey().defaultRandom(),
    projectId: text("project_id").$type<ProjectId>().notNull(),
    type: text("type", { enum: EVENT_TYPE_VALUES }).$type<EventType>().notNull(),
    title: text("title").notNull(),
    location: jsonb("location").$type<Location>(),
    level: text("level", { enum: LEVEL_VALUES }).$type<Level>(),
    status: text("status", { enum: ISSUE_STATUS_VALUES })
      .$type<IssueStatus>()
      .notNull()
      .default("unresolved"),
    priority: text("priority", { enum: ISSUE_PRIORITY_VALUES })
      .$type<IssuePriority>()
      .notNull()
      .default("medium"),
    assigneeId: text("assignee_id"),
    count: integer("count").notNull().default(1),
    firstSeen: timestamp("first_seen", { withTimezone: true }).notNull(),
    lastSeen: timestamp("last_seen", { withTimezone: true }).notNull(),
    representativeEventId: text("representative_event_id").$type<EventId>().notNull(),
  },
  (table) => [
    index("issues_project_last_seen_idx").on(
      table.projectId,
      table.lastSeen.desc(),
      table.id.desc(),
    ),
    index("issues_project_status_last_seen_idx").on(
      table.projectId,
      table.status,
      table.lastSeen.desc(),
      table.id.desc(),
    ),
    check("issues_count_check", sql`${table.count} >= 0`),
    check("issues_seen_order_check", sql`${table.firstSeen} <= ${table.lastSeen}`),
  ],
)

export const savedIssueViews = pgTable(
  "saved_issue_views",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: text("project_id").$type<ProjectId>().notNull(),
    ownerId: text("owner_id").notNull(),
    name: text("name").notNull(),
    query: text("query").notNull(),
    sort: text("sort", { enum: ISSUE_SORT_VALUES }),
    range: text("range"),
    environment: text("environment"),
    status: text("status", { enum: ISSUE_VIEW_STATUS_VALUES }),
    view: text("view", { enum: ISSUE_VIEW_VALUES }),
    trend: text("trend", { enum: ISSUE_TREND_VALUES }),
    start: integer("start"),
    end: integer("end"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("saved_issue_views_project_owner_idx").on(table.projectId, table.ownerId)],
)

export const groupHashes = pgTable(
  "group_hashes",
  {
    projectId: text("project_id").$type<ProjectId>().notNull(),
    strategy: text("strategy").notNull(),
    hash: text("hash").notNull(),
    issueId: uuid("issue_id")
      .$type<IssueId>()
      .references(() => issues.id),
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.strategy, table.hash] }),
    index("group_hashes_issue_idx").on(table.issueId),
  ],
)

export const issueActivities = pgTable(
  "issue_activities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: text("project_id").$type<ProjectId>().notNull(),
    issueId: uuid("issue_id")
      .$type<IssueId>()
      .notNull()
      .references(() => issues.id),
    actorId: text("actor_id").notNull(),
    previousStatus: text("previous_status", { enum: ISSUE_STATUS_VALUES })
      .$type<IssueStatus>()
      .notNull(),
    status: text("status", { enum: ISSUE_STATUS_VALUES }).$type<IssueStatus>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("issue_activities_issue_idx").on(table.projectId, table.issueId, table.createdAt),
  ],
)

const IssueRowSchema = Schema.Struct({
  id: Schema.String.check(Schema.isUUID()),
  projectId: Schema.String,
  type: Schema.Literals(EVENT_TYPE_VALUES),
  title: Schema.String,
  location: Schema.OptionFromNullOr(LocationSchema),
  level: Schema.OptionFromNullOr(Schema.Literals(LEVEL_VALUES)),
  status: IssueStatusSchema,
  priority: IssuePrioritySchema,
  assigneeId: Schema.OptionFromNullOr(Schema.String),
  count: Schema.Int,
  user_count: Schema.optional(Schema.Int),
  period_count: Schema.optional(Schema.Int),
  period_user_count: Schema.optional(Schema.Int),
  trend: Schema.optional(Schema.Array(Schema.Int)),
  trend_start: Schema.optional(Schema.Finite),
  trend_interval: Schema.optional(Schema.Finite),
  firstSeen: Schema.Date,
  lastSeen: Schema.Date,
})

type IssueRow = typeof IssueRowSchema.Type

const codec = IssueRowSchema.pipe(
  Schema.decodeTo(IssueSchema, {
    decode: SchemaGetter.transform((row: IssueRow): typeof IssueSchema.Encoded => ({
      id: row.id,
      project_id: row.projectId,
      type: row.type,
      title: row.title,
      location: Option.getOrNull(row.location),
      level: Option.getOrNull(row.level),
      status: row.status,
      priority: row.priority,
      assignee_id: Option.getOrNull(row.assigneeId),
      count: row.count,
      user_count: row.user_count ?? null,
      period_count: row.period_count ?? null,
      period_user_count: row.period_user_count ?? null,
      trend: row.trend ?? null,
      trend_start: row.trend_start ?? null,
      trend_interval: row.trend_interval ?? null,
      first_seen: row.firstSeen.getTime() / 1000,
      last_seen: row.lastSeen.getTime() / 1000,
    })),
    encode: SchemaGetter.transform((issue: typeof IssueSchema.Encoded): IssueRow => ({
      id: issue.id,
      projectId: issue.project_id,
      type: issue.type,
      title: issue.title,
      location: Option.fromNullOr(issue.location),
      level: Option.fromNullOr(issue.level),
      status: issue.status,
      priority: issue.priority,
      assigneeId: Option.fromNullOr(issue.assignee_id),
      count: issue.count,
      user_count: issue.user_count ?? undefined,
      period_count: issue.period_count ?? undefined,
      period_user_count: issue.period_user_count ?? undefined,
      trend: issue.trend ?? undefined,
      trend_start: issue.trend_start ?? undefined,
      trend_interval: issue.trend_interval ?? undefined,
      firstSeen: new Date(issue.first_seen * 1000),
      lastSeen: new Date(issue.last_seen * 1000),
    })),
  }),
)

export const decodeIssue = (row: unknown): Effect.Effect<Issue, IssueError> =>
  Schema.decodeUnknownEffect(codec)(row).pipe(
    Effect.mapError((cause) => new IssueError({ code: "Corrupt", cause })),
  )
