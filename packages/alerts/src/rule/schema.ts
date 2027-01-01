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

import type { AlertActionSchema } from "../channel/model.ts"
import { DEFAULT_ALERT_THROTTLE_SECONDS, type AlertConditionSchema } from "./model.ts"

export const alertRules = snakeCase.table(
  "alert_rules",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: text().notNull(),
    name: text().notNull(),
    environment: text(),
    condition: jsonb().$type<typeof AlertConditionSchema.Encoded>().notNull(),
    throttleSeconds: integer().notNull().default(DEFAULT_ALERT_THROTTLE_SECONDS),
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
    uniqueIndex("alert_hits_rule_issue_event_idx").on(table.ruleId, table.issueId, table.eventId),
    index("alert_hits_issue_fired_at_idx").on(table.projectId, table.issueId, table.firedAt),
    index("alert_hits_project_fired_at_idx").on(
      table.projectId,
      table.firedAt.desc(),
      table.id.desc(),
    ),
    index("alert_hits_fired_at_idx").on(table.firedAt),
    check("alert_hits_observed_check", sql`${table.observed} >= 0`),
  ],
)
