import {
  EVENT_TYPE_VALUES,
  EventIdSchema,
  LEVEL_VALUES,
  LevelSchema,
  LocationSchema,
  type Location,
} from "@watchpost/events/interfaces"

import { IssueIdSchema } from "@watchpost/issues/model"
import { epochSeconds } from "@watchpost/postgres"
import { createInsertSchema, createSelectSchema } from "drizzle-orm/effect-schema"
import { Schema } from "effect"
import { sql } from "drizzle-orm"
import {
  check,
  index,
  integer,
  jsonb,
  snakeCase,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"
import { GroupingSchema } from "../model.ts"

export const events = snakeCase.table(
  "events",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: text().notNull(),
    eventId: text().notNull(),
    receivedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    timestamp: timestamp({ withTimezone: true }).notNull(),
    type: text({ enum: EVENT_TYPE_VALUES }).notNull(),
    level: text({ enum: LEVEL_VALUES }),
    platform: text(),
    environment: text(),
    release: text(),
    traceId: text(),
    transaction: text(),
    userKey: text(),
    os: text(),
    browser: text(),
    device: text(),
    url: text(),
    issueId: uuid().notNull(),
    configRevision: integer().notNull(),
    grouping: jsonb().$type<typeof GroupingSchema.Encoded>().notNull(),
    title: text().notNull(),
    location: jsonb().$type<Location>(),
  },
  (table) => [
    uniqueIndex("events_project_event_id_idx").on(table.projectId, table.eventId),
    index("events_received_at_idx").on(table.receivedAt),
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
    index("events_project_release_received_at_idx").on(
      table.projectId,
      table.release,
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
    index("events_project_issue_timestamp_idx").on(
      table.projectId,
      table.issueId,
      table.timestamp,
      table.eventId,
    ),
    index("events_project_environment_timestamp_idx").on(
      table.projectId,
      table.environment,
      table.timestamp,
    ),
    check("events_config_revision_check", sql`${table.configRevision} > 0`),
  ],
)

const eventColumns = createSelectSchema(events, {
  eventId: () => EventIdSchema,
  issueId: () => IssueIdSchema,
  level: () => LevelSchema,
  location: () => LocationSchema,
  grouping: () => GroupingSchema,
  timestamp: () => epochSeconds,
  receivedAt: () => epochSeconds,
  configRevision: (column) => column.check(Schema.isGreaterThan(0)),
})

export const eventEdgeColumns = Schema.Struct({
  eventId: eventColumns.fields.eventId,
  release: Schema.OptionFromNullOr(Schema.String),
  timestamp: eventColumns.fields.timestamp,
})

export const encodeEventInsert = Schema.encodeEffect(
  createInsertSchema(events, {
    timestamp: () => epochSeconds,
    receivedAt: () => epochSeconds,
    level: () => Schema.OptionFromNullOr(LevelSchema),
    platform: () => Schema.OptionFromNullOr(Schema.String),
    environment: () => Schema.OptionFromNullOr(Schema.String),
    release: () => Schema.OptionFromNullOr(Schema.String),
    traceId: () => Schema.OptionFromNullOr(Schema.String),
    transaction: () => Schema.OptionFromNullOr(Schema.String),
    userKey: () => Schema.OptionFromNullOr(Schema.String),
    os: () => Schema.OptionFromNullOr(Schema.String),
    browser: () => Schema.OptionFromNullOr(Schema.String),
    device: () => Schema.OptionFromNullOr(Schema.String),
    url: () => Schema.OptionFromNullOr(Schema.String),
    location: () => Schema.OptionFromNullOr(LocationSchema),
    grouping: () => GroupingSchema,
    configRevision: (column) => column.check(Schema.isGreaterThan(0)),
  }),
)
