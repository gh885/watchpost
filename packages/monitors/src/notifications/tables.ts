import { DELIVERY_STATE_VALUES, type AlertActionSchema } from "@watchpost/alerts"
import { leaseQueueColumns } from "@watchpost/postgres"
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

import { MONITOR_KIND_VALUES } from "../crons/model.ts"
import {
  MONITOR_NOTIFICATION_EVENT_VALUES,
  type MonitorNotificationPayloadSchema,
} from "./model.ts"

export const monitorNotifications = snakeCase.table(
  "monitor_notifications",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: text().notNull(),
    monitorKind: text({ enum: MONITOR_KIND_VALUES }).notNull().default("cron"),
    monitorId: uuid().notNull(),
    incidentId: uuid().notNull(),
    event: text({ enum: MONITOR_NOTIFICATION_EVENT_VALUES }).notNull(),
    actionIndex: integer().notNull().default(0),
    target: jsonb().$type<typeof AlertActionSchema.Encoded>().notNull(),
    payload: jsonb().$type<typeof MonitorNotificationPayloadSchema.Encoded>().notNull(),
    state: text({ enum: DELIVERY_STATE_VALUES }).notNull().default("pending"),
    ...leaseQueueColumns(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    deliveredAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    uniqueIndex("monitor_notifications_incident_event_action_idx").on(
      table.incidentId,
      table.event,
      table.actionIndex,
    ),
    index("monitor_notifications_pending_idx").on(table.state, table.availableAt),
    index("monitor_notifications_lease_idx").on(table.state, table.leaseUntil),
    index("monitor_notifications_monitor_created_idx").on(
      table.projectId,
      table.monitorId,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    check("monitor_notifications_attempts_check", sql`${table.attempts} >= 0`),
  ],
)
