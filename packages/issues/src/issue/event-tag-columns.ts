import { events } from "@watchpost/eventstore/db"
import type { AnyPgColumn } from "drizzle-orm/pg-core"

const eventTagColumns = (): Readonly<Record<string, AnyPgColumn>> => ({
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

export const eventTagColumn = (key: string): AnyPgColumn | undefined => {
  const columns = eventTagColumns()
  return Object.hasOwn(columns, key) ? columns[key] : undefined
}

export const eventTagColumnNames = (): readonly (readonly [string, string])[] =>
  Object.entries(eventTagColumns()).map(([key, column]) => [key, column.name] as const)
