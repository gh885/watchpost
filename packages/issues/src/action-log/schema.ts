import { sql } from "drizzle-orm"
import {
  bigint,
  bigserial,
  check,
  index,
  jsonb,
  snakeCase,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

import { ACTION_SOURCE_VALUES, ISSUE_ACTION_TYPE_VALUES } from "./model.ts"

export const issueActionLog = snakeCase.table(
  "issue_action_log",
  {
    id: bigserial({ mode: "number" }).primaryKey(),
    projectId: text().notNull(),
    issueId: uuid().notNull(),
    originHashId: uuid(),
    type: text({ enum: ISSUE_ACTION_TYPE_VALUES }).notNull(),
    source: text({ enum: ACTION_SOURCE_VALUES }).notNull(),
    actorId: text(),
    idempotencyKey: text(),
    data: jsonb().$type<Record<string, unknown>>().notNull(),
    occurredAt: timestamp({ withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (table) => [
    index("issue_action_log_position_idx").on(table.occurredAt, table.id),
    index("issue_action_log_issue_idx").on(table.projectId, table.issueId, table.id),
    index("issue_action_log_issue_activity_idx")
      .on(table.projectId, table.issueId, table.occurredAt.desc(), table.id.desc())
      .where(sql`${table.type} <> 'event_counted'`),
    index("issue_action_log_occurrence_idx")
      .on(table.issueId, table.occurredAt)
      .where(sql`${table.type} = 'event_counted'`),
    index("issue_action_log_occurrence_occurred_at_idx")
      .on(table.occurredAt)
      .where(sql`${table.type} = 'event_counted'`),
    uniqueIndex("issue_action_log_project_idempotency_idx")
      .on(table.projectId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} is not null`),
  ],
)

export const actionLogCursors = snakeCase.table(
  "action_log_cursors",
  {
    name: text().primaryKey(),
    occurredAt: timestamp({ withTimezone: true })
      .notNull()
      .default(sql`to_timestamp(0)`),
    actionId: bigint({ mode: "number" }).notNull().default(0),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [check("action_log_cursors_action_id_check", sql`${table.actionId} >= 0`)],
)
