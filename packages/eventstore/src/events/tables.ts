import {
  EVENT_TYPE_VALUES,
  EventIdSchema,
  LEVEL_VALUES,
  LevelSchema,
  LocationSchema,
  type Location,
} from "@watchpost/events/interfaces"
import { epochSeconds } from "@watchpost/postgres"
import { sql } from "drizzle-orm"
import { createInsertSchema } from "drizzle-orm/effect-schema"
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
import { Schema } from "effect"

import { GroupingSchema, optionalString } from "./model.ts"

export const events = snakeCase.table(
  "events",
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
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
    spanId: text(),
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
    tags: jsonb().$type<Readonly<Record<string, string>>>().notNull().default({}),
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
    index("events_trace_id_idx")
      .on(table.traceId, table.timestamp, table.eventId)
      .where(sql`${table.traceId} is not null`),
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
    check("events_config_revision_check", sql`${table.configRevision} > 0`),
  ],
)

export const eventEdgeColumns = Schema.Struct({
  eventId: EventIdSchema,
  release: optionalString,
  timestamp: epochSeconds,
})

export const encodeEventInsert = Schema.encodeEffect(
  createInsertSchema(events, {
    timestamp: () => epochSeconds,
    receivedAt: () => epochSeconds,
    level: Schema.optionalKey(Schema.OptionFromNullOr(LevelSchema)),
    platform: Schema.optionalKey(optionalString),
    environment: Schema.optionalKey(optionalString),
    release: Schema.optionalKey(optionalString),
    traceId: Schema.optionalKey(optionalString),
    spanId: Schema.optionalKey(optionalString),
    transaction: Schema.optionalKey(optionalString),
    userKey: Schema.optionalKey(optionalString),
    os: Schema.optionalKey(optionalString),
    browser: Schema.optionalKey(optionalString),
    device: Schema.optionalKey(optionalString),
    url: Schema.optionalKey(optionalString),
    location: Schema.optionalKey(Schema.OptionFromNullOr(LocationSchema)),
    grouping: () => GroupingSchema,
    tags: () => Schema.Record(Schema.String, Schema.String),
    configRevision: (column) => column.check(Schema.isGreaterThan(0)),
  }),
)
