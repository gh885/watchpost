import { desc, sql, type SQL, type SQLWrapper } from "drizzle-orm"
import { Effect, Option } from "effect"

export const msTruncated = (expr: SQLWrapper): SQL => sql`date_trunc('milliseconds', ${expr})`

export const msCursorEpoch = (expr: SQLWrapper) =>
  sql<number>`(extract(epoch from ${msTruncated(expr)}) * 1000)::bigint`.mapWith(Number)

export const msOrderDesc = (tsExpr: SQLWrapper, idExpr: SQLWrapper): readonly [SQL, SQL] => [
  desc(msTruncated(tsExpr)),
  desc(idExpr),
]

const msCursorBeforeWith = (
  tsExpr: SQLWrapper,
  idExpr: SQLWrapper,
  timestampMs: number,
  id: SQL,
): SQL => {
  const boundary = new Date(timestampMs)
  const sameMillisecondEnd = new Date(timestampMs + 1)
  return sql`(${tsExpr} < ${boundary} or (${tsExpr} < ${sameMillisecondEnd} and ${idExpr} < ${id}))`
}

export const msCursorBefore = (
  tsExpr: SQLWrapper,
  idExpr: SQLWrapper,
  timestampMs: number,
  id: string,
): SQL => msCursorBeforeWith(tsExpr, idExpr, timestampMs, sql`${id}::uuid`)

export const msCursorBeforeInt = (
  tsExpr: SQLWrapper,
  idExpr: SQLWrapper,
  timestampMs: number,
  id: number,
): SQL => msCursorBeforeWith(tsExpr, idExpr, timestampMs, sql`${id}`)

export const msRowCursor = (row: { readonly cursorAt: number; readonly id: string }) => ({
  timestamp: row.cursorAt,
  id: row.id,
})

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

export const decodeCursorPage = <Row, Cursor, Item, E, R = never>(
  rows: readonly Row[],
  limit: number,
  decode: (items: readonly Row[]) => Effect.Effect<readonly Item[], E, R>,
  cursorOf: (row: Row) => Cursor,
): Effect.Effect<ReturnType<typeof slicePage<Item, Cursor>>, E, R> => {
  const page = slicePage(rows, limit, cursorOf)
  return Effect.map(decode(page.items), (items) => ({
    items,
    nextCursor: page.nextCursor,
  }))
}

export const decodeMsCursorPage = <
  Row extends Parameters<typeof msRowCursor>[0],
  Item,
  E,
  R = never,
>(
  rows: readonly Row[],
  limit: number,
  decode: (items: readonly Row[]) => Effect.Effect<readonly Item[], E, R>,
): Effect.Effect<
  ReturnType<typeof slicePage<Item, Readonly<ReturnType<typeof msRowCursor>>>>,
  E,
  R
> => decodeCursorPage(rows, limit, decode, msRowCursor)
