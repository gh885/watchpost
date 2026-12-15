import { bytea, index, primaryKey, snakeCase, text, timestamp } from "drizzle-orm/pg-core"

export const eventNodes = snakeCase.table(
  "event_node",
  {
    projectId: text().notNull(),
    eventId: text().notNull(),
    data: bytea().notNull(),
    receivedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.eventId] }),
    index("event_node_received_at_idx").on(table.receivedAt),
  ],
)
