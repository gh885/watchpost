import { queryRows } from "@watchpost/testing/postgres"
import { sql } from "drizzle-orm"
import { Schema } from "effect"

const OutcomeRowSchema = Schema.Struct({
  category: Schema.String,
  outcome: Schema.String,
  reason: Schema.String,
  quantity: Schema.Int,
})

export type OutcomeRow = typeof OutcomeRowSchema.Type

export const readOutcomeRows = (projectId: string) =>
  queryRows(
    sql`SELECT category, outcome, reason, quantity::int AS quantity
        FROM ingest_outcomes WHERE project_id = ${projectId}`,
    OutcomeRowSchema,
  )

export const outcomeQuantity = (
  rows: readonly OutcomeRow[],
  match: { readonly outcome: string; readonly reason?: string; readonly category?: string },
): number =>
  rows
    .filter(
      (row) =>
        row.outcome === match.outcome &&
        (match.reason === undefined || row.reason === match.reason) &&
        (match.category === undefined || row.category === match.category),
    )
    .reduce((sum, row) => sum + row.quantity, 0)
