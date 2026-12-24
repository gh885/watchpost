import { epochSeconds, leaseQueueColumns } from "@watchpost/postgres"
import { sql } from "drizzle-orm"
import { createInsertSchema, createSelectSchema } from "drizzle-orm/effect-schema"
import {
  check,
  index,
  jsonb,
  primaryKey,
  snakeCase,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"
import { Schema } from "effect"

import { EventPayloadSchema } from "./model.ts"

const INBOX_STATE_VALUES = ["pending", "processing", "failed"] as const

export const inbox = snakeCase.table(
  "ingest_inbox",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: text().notNull(),
    eventId: text().notNull(),
    payload: jsonb().$type<typeof EventPayloadSchema.Encoded>().notNull(),
    receivedAt: timestamp({ withTimezone: true }).notNull(),
    state: text().notNull().default("pending"),
    ...leaseQueueColumns(),
  },
  (table) => [
    uniqueIndex("ingest_project_event_idx").on(table.projectId, table.eventId),
    index("ingest_pending_idx")
      .on(table.availableAt, table.id)
      .where(sql`${table.state} = 'pending'`),
    index("ingest_lease_idx")
      .on(table.leaseUntil, table.id)
      .where(sql`${table.state} = 'processing'`),
    index("ingest_failed_idx")
      .on(table.availableAt.desc(), table.id.desc())
      .where(sql`${table.state} = 'failed'`),
    check("ingest_inbox_state_check", sql`${table.state} in ('pending', 'processing', 'failed')`),
    check("ingest_inbox_attempts_check", sql`${table.attempts} >= 0`),
  ],
)

export const ingestDedup = snakeCase.table(
  "ingest_dedup",
  {
    projectId: text().notNull(),
    eventId: text().notNull(),
    receivedAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({ name: "ingest_dedup_pkey", columns: [table.projectId, table.eventId] }),
    index("ingest_dedup_received_at_idx").on(table.receivedAt),
  ],
)

const inboxRow = createSelectSchema(inbox, {
  payload: () => EventPayloadSchema,
  state: () => Schema.Literals(INBOX_STATE_VALUES),
  attempts: (column) => column.check(Schema.isGreaterThanOrEqualTo(0)),
  receivedAt: () => epochSeconds,
  availableAt: () => epochSeconds,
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
