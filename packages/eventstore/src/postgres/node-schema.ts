import type { EventId } from "@watchpost/events/interfaces"
import { type ProjectId } from "@watchpost/projects/model"
import { bytea, index, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core"

export const eventNodes = pgTable(
  "event_node",
  {
    projectId: text("project_id").$type<ProjectId>().notNull(),
    eventId: text("event_id").$type<EventId>().notNull(),
    data: bytea("data").notNull(),
    timestamp: timestamp("timestamp", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.eventId] }),
    index("event_node_timestamp_idx").on(table.timestamp),
  ],
)
