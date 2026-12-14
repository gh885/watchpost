import { sql } from "drizzle-orm"
import {
  boolean,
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

import type { AlertActionSchema, AlertConditionSchema } from "../model.ts"
import type { NotificationPayloadSchema } from "../notification.ts"

export const alertRules = snakeCase.table(
  "alert_rules",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: text().notNull(),
    name: text().notNull(),
    condition: jsonb().$type<typeof AlertConditionSchema.Encoded>().notNull(),
    throttleSeconds: integer().notNull().default(300),
    enabled: boolean().notNull().default(true),
    actions: jsonb()
      .$type<readonly (typeof AlertActionSchema.Encoded)[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("alert_rules_project_idx")
      .on(table.projectId)
      .where(sql`${table.enabled}`),
    check("alert_rules_throttle_seconds_check", sql`${table.throttleSeconds} >= 0`),
  ],
)

export const alertRuleStates = snakeCase.table(
  "alert_rule_states",
  {
    ruleId: uuid()
      .notNull()
      .references(() => alertRules.id, { onDelete: "cascade" }),
    issueId: uuid().notNull(),
    lastFiredAt: timestamp({ withTimezone: true }).notNull(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.ruleId, table.issueId] })],
)

export const alertHits = snakeCase.table(
  "alert_hits",
  {
    id: uuid().primaryKey().defaultRandom(),
    ruleId: uuid().notNull(),
    projectId: text().notNull(),
    issueId: uuid().notNull(),
    eventId: text().notNull(),
    condition: jsonb().$type<typeof AlertConditionSchema.Encoded>().notNull(),
    observed: integer().notNull(),
    firedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("alert_hits_rule_fired_at_idx").on(table.ruleId, table.firedAt),
    uniqueIndex("alert_hits_rule_event_idx").on(table.ruleId, table.eventId),
    index("alert_hits_issue_fired_at_idx").on(table.projectId, table.issueId, table.firedAt),
    check("alert_hits_observed_check", sql`${table.observed} >= 0`),
  ],
)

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
