import type { AlertActionSchema } from "@watchpost/alerts"
import { sql } from "drizzle-orm"
import {
  boolean,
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

import {
  CHECKIN_STATUS_VALUES,
  CRON_ENV_STATUS_VALUES,
  CRON_MONITOR_STATUS_VALUES,
  type CronMonitorConfig,
} from "./model.ts"

export const cronMonitors = snakeCase.table(
  "cron_monitors",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: text().notNull(),
    slug: text().notNull(),
    name: text().notNull(),
    status: text({ enum: CRON_MONITOR_STATUS_VALUES }).notNull().default("active"),
    isUpserting: boolean().notNull().default(false),
    isMuted: boolean().notNull().default(false),
    config: jsonb().$type<CronMonitorConfig>().notNull(),
    alertActions: jsonb()
      .$type<readonly (typeof AlertActionSchema.Encoded)[]>()
      .notNull()
      .default([]),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("cron_monitors_project_slug_idx").on(table.projectId, table.slug),
    index("cron_monitors_project_created_idx").on(
      table.projectId,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    check(
      "cron_monitors_status_check",
      sql`${table.status} in (${sql
        .join(
          CRON_MONITOR_STATUS_VALUES.map((value) => sql`${value}`),
          sql`, `,
        )
        .inlineParams()})`,
    ),
  ],
)

export const cronMonitorEnvironments = snakeCase.table(
  "cron_monitor_environments",
  {
    id: uuid().primaryKey().defaultRandom(),
    monitorId: uuid()
      .notNull()
      .references(() => cronMonitors.id, { onDelete: "cascade" }),
    projectId: text().notNull(),
    environment: text().notNull(),
    status: text({ enum: CRON_ENV_STATUS_VALUES }).notNull().default("active"),
    isMuted: boolean().notNull().default(false),
    lastCheckin: timestamp({ withTimezone: true }),
    nextCheckin: timestamp({ withTimezone: true }),
    nextCheckinLatest: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("cron_monitor_environments_monitor_env_idx").on(table.monitorId, table.environment),
    index("cron_monitor_environments_project_idx").on(table.projectId),
    index("cron_monitor_environments_next_latest_idx")
      .on(table.nextCheckinLatest)
      .where(sql`${table.nextCheckinLatest} is not null`),
    check(
      "cron_monitor_environments_status_check",
      sql`${table.status} in (${sql
        .join(
          CRON_ENV_STATUS_VALUES.map((value) => sql`${value}`),
          sql`, `,
        )
        .inlineParams()})`,
    ),
  ],
)

const monitorEnvironmentRefColumns = () => ({
  projectId: text().notNull(),
  monitorId: uuid()
    .notNull()
    .references(() => cronMonitors.id, { onDelete: "cascade" }),
  monitorEnvironmentId: uuid()
    .notNull()
    .references(() => cronMonitorEnvironments.id, { onDelete: "cascade" }),
  environment: text().notNull(),
})

export const cronCheckIns = snakeCase.table(
  "cron_check_ins",
  {
    id: uuid().primaryKey().defaultRandom(),
    guid: text().notNull(),
    ...monitorEnvironmentRefColumns(),
    status: text({ enum: CHECKIN_STATUS_VALUES }).notNull(),
    durationMs: integer(),
    expectedTime: timestamp({ withTimezone: true }),
    timeoutAt: timestamp({ withTimezone: true }),
    traceId: text(),
    release: text(),
    dateAdded: timestamp({ withTimezone: true }).notNull(),
    dateUpdated: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("cron_check_ins_project_guid_idx").on(table.projectId, table.guid),
    index("cron_check_ins_env_date_added_idx").on(
      table.monitorEnvironmentId,
      table.dateAdded.desc(),
      table.id.desc(),
    ),
    index("cron_check_ins_monitor_date_added_idx").on(
      table.projectId,
      table.monitorId,
      table.dateAdded.desc(),
      table.id.desc(),
    ),
    index("cron_check_ins_timeout_idx")
      .on(table.timeoutAt)
      .where(sql`${table.status} = 'in_progress' and ${table.timeoutAt} is not null`),
    index("cron_check_ins_in_progress_latest_idx")
      .on(table.monitorEnvironmentId, table.dateAdded.desc())
      .where(sql`${table.status} = 'in_progress'`),
    index("cron_check_ins_date_added_idx").on(table.dateAdded),
    check(
      "cron_check_ins_status_check",
      sql`${table.status} in (${sql
        .join(
          CHECKIN_STATUS_VALUES.map((value) => sql`${value}`),
          sql`, `,
        )
        .inlineParams()})`,
    ),
    check(
      "cron_check_ins_duration_check",
      sql`${table.durationMs} is null or ${table.durationMs} >= 0`,
    ),
  ],
)

export const cronIncidents = snakeCase.table(
  "cron_incidents",
  {
    id: uuid().primaryKey().defaultRandom(),
    ...monitorEnvironmentRefColumns(),
    startingCheckinId: uuid().notNull(),
    resolvingCheckinId: uuid(),
    startingTimestamp: timestamp({ withTimezone: true }).notNull(),
    lastSuccessfulTimestamp: timestamp({ withTimezone: true }),
    resolvedAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    uniqueIndex("cron_incidents_open_env_idx")
      .on(table.monitorEnvironmentId)
      .where(sql`${table.resolvingCheckinId} is null`),
    index("cron_incidents_monitor_started_idx").on(
      table.projectId,
      table.monitorId,
      table.startingTimestamp.desc(),
      table.id.desc(),
    ),
    index("cron_incidents_resolved_at_idx")
      .on(table.resolvedAt)
      .where(sql`${table.resolvedAt} is not null`),
  ],
)
