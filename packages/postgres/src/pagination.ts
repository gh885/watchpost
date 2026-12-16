import { Option } from "effect"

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
