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

import type { AlertActionSchema } from "../rule/model.ts"
import type { NotificationPayloadSchema } from "./model.ts"

export const notificationOutbox = snakeCase.table(
  "notification_outbox",
  {
    id: uuid().primaryKey().defaultRandom(),
    ruleId: uuid().notNull(),
    hitId: uuid().notNull(),
    actionIndex: integer().notNull().default(0),
    target: jsonb().$type<typeof AlertActionSchema.Encoded>().notNull(),
    payload: jsonb().$type<typeof NotificationPayloadSchema.Encoded>().notNull(),
    state: text({ enum: ["pending", "processing", "delivered", "failed"] })
      .notNull()
      .default("pending"),
    attempts: integer().notNull().default(0),
    availableAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    leaseToken: uuid(),
    leaseUntil: timestamp({ withTimezone: true }),
    lastError: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    deliveredAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    uniqueIndex("notification_outbox_hit_action_idx").on(table.hitId, table.actionIndex),
    index("notification_outbox_pending_idx").on(table.state, table.availableAt),
    index("notification_outbox_lease_idx").on(table.state, table.leaseUntil),
    check("notification_outbox_attempts_check", sql`${table.attempts} >= 0`),
  ],
)
