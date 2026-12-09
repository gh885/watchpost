import {
  EVENT_TYPE_VALUES,
  LEVEL_VALUES,
  type EventType,
  type Level,
  type Location,
  type EventId,
} from "@watchpost/events/interfaces"

import { type IssueId } from "@watchpost/issues/model"
import { type ProjectId } from "@watchpost/projects/model"
import { sql } from "drizzle-orm"
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"
import type { GroupingSchema } from "../eventstore.ts"

export const events = pgTable(
  "events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: text("project_id").$type<ProjectId>().notNull(),
    eventId: text("event_id").$type<EventId>().notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    timestamp: timestamp("timestamp", { withTimezone: true }).notNull(),
    type: text("type", { enum: EVENT_TYPE_VALUES }).$type<EventType>().notNull(),
    level: text("level", { enum: LEVEL_VALUES }).$type<Level>(),
    platform: text("platform"),
    environment: text("environment"),
    release: text("release"),
    traceId: text("trace_id"),
    userKey: text("user_key"),
    issueId: uuid("issue_id").$type<IssueId>().notNull(),
    configRevision: integer("config_revision").notNull(),
    grouping: jsonb("grouping").$type<typeof GroupingSchema.Encoded>().notNull(),
    title: text("title").notNull(),
    location: jsonb("location").$type<Location>(),
  },
  (table) => [
    uniqueIndex("events_project_event_id_idx").on(table.projectId, table.eventId),
    index("events_project_received_at_idx").on(
      table.projectId,
      table.receivedAt.desc(),
      table.id.desc(),
    ),
    index("events_project_environment_received_at_idx").on(
      table.projectId,
      table.environment,
      table.receivedAt.desc(),
      table.id.desc(),
    ),
    index("events_trace_id_idx").on(table.traceId),
    index("events_project_issue_user_key_idx").on(table.projectId, table.issueId, table.userKey),
    index("events_project_issue_received_at_idx").on(
      table.projectId,
      table.issueId,
      table.receivedAt.desc(),
      table.id.desc(),
    ),
    index("events_project_issue_timestamp_idx").on(table.projectId, table.issueId, table.timestamp),
    index("events_project_environment_timestamp_idx").on(
      table.projectId,
      table.environment,
      table.timestamp,
    ),
    check("events_config_revision_check", sql`${table.configRevision} > 0`),
  ],
)
