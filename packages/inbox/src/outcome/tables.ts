import { sql } from "drizzle-orm"
import { check, index, integer, snakeCase, text, timestamp, uuid } from "drizzle-orm/pg-core"

import { DATA_CATEGORY_VALUES, OUTCOME_VALUES } from "./model.ts"

export const ingestOutcomes = snakeCase.table(
  "ingest_outcomes",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: text().notNull(),
    eventId: text(),
    category: text({ enum: DATA_CATEGORY_VALUES }).notNull(),
    outcome: text({ enum: OUTCOME_VALUES }).notNull(),
    reason: text(),
    quantity: integer().notNull().default(1),
    receivedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("ingest_outcomes_received_at_idx").on(table.receivedAt),
    index("ingest_outcomes_project_received_at_idx").on(table.projectId, table.receivedAt),
    index("ingest_outcomes_project_outcome_received_at_idx").on(
      table.projectId,
      table.outcome,
      table.receivedAt,
    ),
    index("ingest_outcomes_project_category_outcome_received_at_idx").on(
      table.projectId,
      table.category,
      table.outcome,
      table.receivedAt,
    ),
    check("ingest_outcomes_quantity_check", sql`${table.quantity} > 0`),
  ],
)
