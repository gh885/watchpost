import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core"

export type EventTable = PgTable & {
  readonly projectId: AnyPgColumn<{ data: string; notNull: true }>
  readonly issueId: AnyPgColumn<{ data: string; notNull: true }>
  readonly timestamp: AnyPgColumn<{ data: Date; notNull: true }>
  readonly environment: AnyPgColumn<{ data: string }>
  readonly release: AnyPgColumn<{ data: string }>
  readonly userKey: AnyPgColumn<{ data: string }>
}
