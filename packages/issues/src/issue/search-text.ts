import { sql, type SQLWrapper } from "drizzle-orm"

export const issueSearchText = (source: {
  readonly title: SQLWrapper
  readonly id: SQLWrapper
  readonly location: SQLWrapper
}) =>
  sql`lower(${source.title} || ' ' || ${source.id}::text || ' ' || coalesce(${source.location}::text, ''))`
