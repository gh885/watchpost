import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core"

export type EventTable = PgTable & {
  readonly projectId: AnyPgColumn<{ data: string; notNull: true }>
  readonly issueId: AnyPgColumn<{ data: string; notNull: true }>
  readonly timestamp: AnyPgColumn<{ data: Date; notNull: true }>
  readonly type: AnyPgColumn<{ data: string; notNull: true }>
  readonly level: AnyPgColumn<{ data: string }>
  readonly environment: AnyPgColumn<{ data: string }>
  readonly release: AnyPgColumn<{ data: string }>
  readonly userKey: AnyPgColumn<{ data: string }>
  readonly browser: AnyPgColumn<{ data: string }>
  readonly os: AnyPgColumn<{ data: string }>
  readonly device: AnyPgColumn<{ data: string }>
  readonly url: AnyPgColumn<{ data: string }>
  readonly transaction: AnyPgColumn<{ data: string }>
  readonly traceId: AnyPgColumn<{ data: string }>
  readonly platform: AnyPgColumn<{ data: string }>
  readonly tags: AnyPgColumn<{ data: Readonly<Record<string, string>>; notNull: true }>
}
