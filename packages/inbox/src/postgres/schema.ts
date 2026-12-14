import { epochSeconds } from "@watchpost/postgres"
import { sql } from "drizzle-orm"
import { createInsertSchema, createSelectSchema } from "drizzle-orm/effect-schema"
import {
  check,
  index,
  integer,
  jsonb,
  snakeCase,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"
import { Schema } from "effect"

import { EventPayloadSchema } from "../event-payload.ts"

const INBOX_STATE_VALUES = ["pending", "processing", "completed", "failed"] as const

export const inbox = snakeCase.table(
  "ingest_inbox",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: text().notNull(),
    eventId: text().notNull(),
    payload: jsonb().$type<typeof EventPayloadSchema.Encoded>().notNull(),
    receivedAt: timestamp({ withTimezone: true }).notNull(),
    state: text().notNull().default("pending"),
    attempts: integer().notNull().default(0),
    availableAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    leaseToken: uuid(),
    leaseUntil: timestamp({ withTimezone: true }),
    lastError: text(),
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

const inboxRow = createSelectSchema(inbox, {
  payload: () => EventPayloadSchema,
  state: () => Schema.Literals(INBOX_STATE_VALUES),
  attempts: (column) => column.check(Schema.isGreaterThanOrEqualTo(0)),
  receivedAt: () => epochSeconds,
  availableAt: () => epochSeconds,
  leaseUntil: () => epochSeconds,
})

export const inboxColumns = Schema.Struct({
  ...inboxRow.fields,
  leaseToken: Schema.OptionFromNullOr(Schema.String),
  leaseUntil: Schema.OptionFromNullOr(epochSeconds),
})

export const encodeInboxInsert = Schema.encodeEffect(
  createInsertSchema(inbox, {
    payload: () => EventPayloadSchema,
    receivedAt: () => epochSeconds,
  }),
)
