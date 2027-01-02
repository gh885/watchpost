import type { UnavailableError } from "@watchpost/failure"
import { type SQL, sql } from "drizzle-orm"
import type { PgTable } from "drizzle-orm/pg-core"
import { Effect } from "effect"

import type { Queryable } from "./client.ts"
import { atDatabase } from "./failure.ts"

export const deleteBatch = <T extends PgTable>(
  db: Queryable,
  table: T,
  where: SQL,
  batchSize: number,
) =>
  db
    .delete(table)
    .where(
      sql`ctid = any(array(select ctid from ${table} where ${where} limit ${batchSize} for update))`,
    )

export const deleteInBatches = Effect.fnUntraced(function* (
  db: Queryable,
  table: PgTable,
  where: SQL,
  batchSize: number,
): Effect.fn.Return<number, UnavailableError> {
  if (batchSize <= 0) return 0
  let total = 0
  let deleted = batchSize
  while (deleted >= batchSize) {
    const result = yield* deleteBatch(db, table, where, batchSize).pipe(atDatabase)
    deleted = result.rowCount ?? 0
    total += deleted
  }
  return total
})
