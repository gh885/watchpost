import { sql } from "drizzle-orm"
import { check, index, snakeCase, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core"

import { FEEDBACK_SOURCE_VALUES, FEEDBACK_STATUS_VALUES } from "./model.ts"

export const userFeedback = snakeCase.table(
  "user_feedback",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: text().notNull(),
    eventId: text().notNull(),
    associatedEventId: text(),
    issueId: uuid(),
    source: text({ enum: FEEDBACK_SOURCE_VALUES }).notNull(),
    name: text(),
    email: text(),
    message: text().notNull(),
    url: text(),
    environment: text(),
    release: text(),
    status: text({ enum: FEEDBACK_STATUS_VALUES }).notNull().default("unresolved"),
    timestamp: timestamp({ withTimezone: true }).notNull(),
    receivedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("user_feedback_project_event_source_idx").on(
      table.projectId,
      table.eventId,
      table.source,
    ),
    index("user_feedback_project_received_at_idx").on(
      table.projectId,
      table.receivedAt.desc(),
      table.id.desc(),
    ),
    index("user_feedback_project_status_received_at_idx").on(
      table.projectId,
      table.status,
      table.receivedAt.desc(),
      table.id.desc(),
    ),
    index("user_feedback_project_issue_idx")
      .on(table.projectId, table.issueId, table.receivedAt.desc(), table.id.desc())
      .where(sql`${table.issueId} is not null`),
    index("user_feedback_project_associated_event_idx")
      .on(table.projectId, table.associatedEventId)
      .where(sql`${table.associatedEventId} is not null`),
    index("user_feedback_received_at_idx").on(table.receivedAt),
    check(
      "user_feedback_source_check",
      sql`${table.source} in (${sql
        .join(
          FEEDBACK_SOURCE_VALUES.map((value) => sql`${value}`),
          sql`, `,
        )
        .inlineParams()})`,
    ),
    check(
      "user_feedback_status_check",
      sql`${table.status} in (${sql
        .join(
          FEEDBACK_STATUS_VALUES.map((value) => sql`${value}`),
          sql`, `,
        )
        .inlineParams()})`,
    ),
  ],
)
