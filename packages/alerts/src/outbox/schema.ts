import { deliveryLeaseColumns } from "@watchpost/postgres"
import { sql } from "drizzle-orm"
import {
  check,
  index,
  integer,
  jsonb,
  snakeCase,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

import { DELIVERY_STATE_VALUES, type AlertActionSchema } from "../channel/model.ts"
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
    state: text({ enum: DELIVERY_STATE_VALUES }).notNull().default("pending"),
    ...deliveryLeaseColumns(),
  },
  (table) => [
    uniqueIndex("notification_outbox_hit_action_idx").on(table.hitId, table.actionIndex),
    index("notification_outbox_pending_idx")
      .on(table.availableAt, table.id)
      .where(sql`${table.state} = 'pending'`),
    index("notification_outbox_lease_idx")
      .on(table.leaseUntil, table.id)
      .where(sql`${table.state} = 'processing'`),
    index("notification_outbox_created_at_idx").on(table.createdAt.desc(), table.id.desc()),
    check("notification_outbox_attempts_check", sql`${table.attempts} >= 0`),
  ],
)
