import { sql, type SQL, type SQLWrapper } from "drizzle-orm"
import { Option } from "effect"

export const msTruncated = (expr: SQLWrapper): SQL => sql`date_trunc('milliseconds', ${expr})`

export const msCursorEpoch = (expr: SQLWrapper) =>
  sql<number>`(extract(epoch from date_trunc('milliseconds', ${expr})) * 1000)::bigint`.mapWith(
    Number,
  )

export const msCursorBefore = (
  tsExpr: SQLWrapper,
  idExpr: SQLWrapper,
  timestampMs: number,
  id: string,
): SQL => {
  const boundary = new Date(timestampMs)
  const sameMillisecondEnd = new Date(timestampMs + 1)
  return sql`(${tsExpr} < ${boundary} or (${tsExpr} < ${sameMillisecondEnd} and ${idExpr} < ${id}::uuid))`
}

export const slicePage = <Row, Cursor>(
  rows: readonly Row[],
  limit: number,
  cursorOf: (row: Row) => Cursor,
): { readonly items: readonly Row[]; readonly nextCursor: Option.Option<Cursor> } => {
  const hasMore = rows.length > limit
  const items = hasMore ? rows.slice(0, limit) : rows
  const last = items[items.length - 1]
  return {
    items,
    nextCursor: hasMore && last !== undefined ? Option.some(cursorOf(last)) : Option.none(),
  }
}
