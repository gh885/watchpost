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

const eventTagColumns = (events: EventTable): Readonly<Record<string, AnyPgColumn>> => ({
  environment: events.environment,
  release: events.release,
  user: events.userKey,
  browser: events.browser,
  os: events.os,
  device: events.device,
  url: events.url,
  transaction: events.transaction,
  trace: events.traceId,
  platform: events.platform,
  level: events.level,
  interface_type: events.type,
})

export const eventTagColumn = (events: EventTable, key: string): AnyPgColumn | undefined => {
  const columns = eventTagColumns(events)
  return Object.hasOwn(columns, key) ? columns[key] : undefined
}

export const eventTagColumnNames = (events: EventTable): readonly (readonly [string, string])[] =>
  Object.entries(eventTagColumns(events)).map(([key, column]) => [key, column.name] as const)
