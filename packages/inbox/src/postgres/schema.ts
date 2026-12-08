import type { EventPayloadSchema } from "../event-payload.ts"
import { sql } from "drizzle-orm"
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

export const inbox = pgTable(
  "ingest_inbox",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: text("project_id").notNull(),
    eventId: text("event_id").notNull(),
    payload: jsonb("payload").$type<typeof EventPayloadSchema.Encoded>().notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),
    state: text("state").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    availableAt: timestamp("available_at", { withTimezone: true }).notNull().defaultNow(),
    leaseToken: uuid("lease_token"),
    leaseUntil: timestamp("lease_until", { withTimezone: true }),
    lastError: text("last_error"),
  },
  (table) => [
    uniqueIndex("ingest_project_event_idx").on(table.projectId, table.eventId),
    index("ingest_pending_idx").on(table.state, table.availableAt),
    index("ingest_lease_idx").on(table.state, table.leaseUntil),
    check(
      "ingest_inbox_state_check",
      sql`${table.state} in ('pending', 'processing', 'completed', 'failed')`,
    ),
    check("ingest_inbox_attempts_check", sql`${table.attempts} >= 0`),
  ],
)
