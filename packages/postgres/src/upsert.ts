import { sql, type SQLWrapper } from "drizzle-orm"

export const seenRangeSet = (
  table: { readonly firstSeen: SQLWrapper; readonly lastSeen: SQLWrapper },
  firstSeen: SQLWrapper | Date,
  lastSeen: SQLWrapper | Date = firstSeen,
) => ({
  firstSeen: sql`least(${table.firstSeen}, ${firstSeen})`,
  lastSeen: sql`greatest(${table.lastSeen}, ${lastSeen})`,
})
