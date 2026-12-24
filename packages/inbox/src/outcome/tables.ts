import { sql } from "drizzle-orm"
import { bigint, check, index, primaryKey, snakeCase, text, timestamp } from "drizzle-orm/pg-core"

import { DATA_CATEGORY_VALUES, OUTCOME_VALUES } from "./model.ts"

export const ingestOutcomes = snakeCase.table(
  "ingest_outcomes",
  {
    projectId: text().notNull(),
    bucket: timestamp({ withTimezone: true }).notNull(),
    category: text({ enum: DATA_CATEGORY_VALUES }).notNull(),
    outcome: text({ enum: OUTCOME_VALUES }).notNull(),
    reason: text().notNull().default(""),
    quantity: bigint({ mode: "number" }).notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.projectId, table.bucket, table.category, table.outcome, table.reason],
    }),
    index("ingest_outcomes_bucket_idx").on(table.bucket),
    check("ingest_outcomes_quantity_check", sql`${table.quantity} > 0`),
  ],
)
