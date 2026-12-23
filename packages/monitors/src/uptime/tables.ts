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

import { DEFAULT_MONITOR_ENVIRONMENT } from "../crons/model.ts"
import {
  DEFAULT_UPTIME_DOWNTIME_THRESHOLD,
  DEFAULT_UPTIME_INTERVAL_SECONDS,
  DEFAULT_UPTIME_RECOVERY_THRESHOLD,
  DEFAULT_UPTIME_TIMEOUT_MS,
  MAX_UPTIME_THRESHOLD,
  MAX_UPTIME_TIMEOUT_MS,
  MIN_UPTIME_TIMEOUT_MS,
  UPTIME_CHECK_STATUS_VALUES,
  UPTIME_FAILURE_REASON_VALUES,
  UPTIME_HEALTH_STATUS_VALUES,
  UPTIME_HTTP_METHOD_VALUES,
  UPTIME_INTERVAL_SECONDS_VALUES,
  UPTIME_MONITOR_STATUS_VALUES,
  type UptimeHeader,
} from "./model.ts"

const sqlTextEnum = (values: readonly string[]) =>
  sql.join(
    values.map((value) => sql`${value}`),
    sql`, `,
  )

const sqlIntEnum = (values: readonly number[]) =>
  sql.join(
    values.map((value) => sql`${value}`),
    sql`, `,
  )

export const uptimeMonitors = snakeCase.table(
  "uptime_monitors",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: text().notNull(),
    name: text().notNull(),
    url: text().notNull(),
    method: text({ enum: UPTIME_HTTP_METHOD_VALUES }).notNull().default("GET"),
    headers: jsonb().$type<readonly UptimeHeader[]>().notNull().default([]),
    body: text(),
    intervalSeconds: integer().notNull().default(DEFAULT_UPTIME_INTERVAL_SECONDS),
    timeoutMs: integer().notNull().default(DEFAULT_UPTIME_TIMEOUT_MS),
    expectedStatus: integer(),
    bodyContains: text(),
    followRedirects: boolean().notNull().default(true),
    environment: text().notNull().default(DEFAULT_MONITOR_ENVIRONMENT),
    status: text({ enum: UPTIME_MONITOR_STATUS_VALUES }).notNull().default("active"),
    uptimeStatus: text({ enum: UPTIME_HEALTH_STATUS_VALUES }).notNull().default("active"),
    isMuted: boolean().notNull().default(false),
    downtimeThreshold: integer().notNull().default(DEFAULT_UPTIME_DOWNTIME_THRESHOLD),
    recoveryThreshold: integer().notNull().default(DEFAULT_UPTIME_RECOVERY_THRESHOLD),
    consecutiveFailures: integer().notNull().default(0),
    consecutiveSuccesses: integer().notNull().default(0),
    alertActions: jsonb()
      .$type<readonly (typeof AlertActionSchema.Encoded)[]>()
      .notNull()
      .default([]),
    lastCheckAt: timestamp({ withTimezone: true }),
    nextCheckAt: timestamp({ withTimezone: true }),
    leaseUntil: timestamp({ withTimezone: true }),
    lastStatusCode: integer(),
    lastDurationMs: integer(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("uptime_monitors_project_created_idx").on(
      table.projectId,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("uptime_monitors_due_idx")
      .on(table.nextCheckAt)
      .where(sql`${table.status} = 'active' and ${table.nextCheckAt} is not null`),
    check(
      "uptime_monitors_status_check",
      sql`${table.status} in (${sqlTextEnum(UPTIME_MONITOR_STATUS_VALUES).inlineParams()})`,
    ),
    check(
      "uptime_monitors_uptime_status_check",
      sql`${table.uptimeStatus} in (${sqlTextEnum(UPTIME_HEALTH_STATUS_VALUES).inlineParams()})`,
    ),
    check(
      "uptime_monitors_method_check",
      sql`${table.method} in (${sqlTextEnum(UPTIME_HTTP_METHOD_VALUES).inlineParams()})`,
    ),
    check(
      "uptime_monitors_interval_check",
      sql`${table.intervalSeconds} in (${sqlIntEnum(UPTIME_INTERVAL_SECONDS_VALUES).inlineParams()})`,
    ),
    check(
      "uptime_monitors_timeout_check",
      sql`${table.timeoutMs} >= ${MIN_UPTIME_TIMEOUT_MS} and ${table.timeoutMs} <= ${MAX_UPTIME_TIMEOUT_MS}`.inlineParams(),
    ),
    check(
      "uptime_monitors_expected_status_check",
      sql`${table.expectedStatus} is null or (${table.expectedStatus} >= 100 and ${table.expectedStatus} <= 599)`,
    ),
    check(
      "uptime_monitors_thresholds_check",
      sql`${table.downtimeThreshold} >= 1 and ${table.downtimeThreshold} <= ${MAX_UPTIME_THRESHOLD} and ${table.recoveryThreshold} >= 1 and ${table.recoveryThreshold} <= ${MAX_UPTIME_THRESHOLD}`.inlineParams(),
    ),
    check(
      "uptime_monitors_counters_check",
      sql`${table.consecutiveFailures} >= 0 and ${table.consecutiveSuccesses} >= 0`,
    ),
  ],
)

export const uptimeChecks = snakeCase.table(
  "uptime_checks",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: text().notNull(),
    monitorId: uuid()
      .notNull()
      .references(() => uptimeMonitors.id, { onDelete: "cascade" }),
    status: text({ enum: UPTIME_CHECK_STATUS_VALUES }).notNull(),
    reason: text({ enum: UPTIME_FAILURE_REASON_VALUES }),
    httpStatusCode: integer(),
    durationMs: integer().notNull(),
    errorMessage: text(),
    checkedAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    index("uptime_checks_monitor_checked_idx").on(
      table.projectId,
      table.monitorId,
      table.checkedAt.desc(),
      table.id.desc(),
    ),
    index("uptime_checks_checked_at_idx").on(table.checkedAt),
    check(
      "uptime_checks_status_check",
      sql`${table.status} in (${sqlTextEnum(UPTIME_CHECK_STATUS_VALUES).inlineParams()})`,
    ),
    check("uptime_checks_duration_check", sql`${table.durationMs} >= 0`),
  ],
)

export const uptimeIncidents = snakeCase.table(
  "uptime_incidents",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: text().notNull(),
    monitorId: uuid()
      .notNull()
      .references(() => uptimeMonitors.id, { onDelete: "cascade" }),
    startingCheckId: uuid().notNull(),
    resolvingCheckId: uuid(),
    startingTimestamp: timestamp({ withTimezone: true }).notNull(),
    lastSuccessfulTimestamp: timestamp({ withTimezone: true }),
    resolvedAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    uniqueIndex("uptime_incidents_open_monitor_idx")
      .on(table.monitorId)
      .where(sql`${table.resolvingCheckId} is null`),
    index("uptime_incidents_monitor_started_idx").on(
      table.projectId,
      table.monitorId,
      table.startingTimestamp.desc(),
      table.id.desc(),
    ),
    index("uptime_incidents_resolved_at_idx")
      .on(table.resolvedAt)
      .where(sql`${table.resolvedAt} is not null`),
  ],
)
