import { epochSeconds, leaseQueueColumns } from "@watchpost/postgres"
import { sql } from "drizzle-orm"
import { createInsertSchema, createSelectSchema } from "drizzle-orm/effect-schema"
import {
  bytea,
  check,
  foreignKey,
  index,
  jsonb,
  primaryKey,
  snakeCase,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
  type ExtraConfigColumn,
} from "drizzle-orm/pg-core"
import { Schema, Struct } from "effect"

import {
  INGEST_ITEM_TYPE_VALUES,
  IngestItemPayloadSchema,
  EventPayloadSchema,
  type EventTopic,
} from "./model.ts"

const INBOX_STATE_VALUES = ["pending", "processing", "failed"] as const
const inboxStateList = sql
  .join(
    INBOX_STATE_VALUES.map((value) => sql`${value}`),
    sql`, `,
  )
  .inlineParams()

const inboxQueueIndexes = (
  prefix: string,
  table: {
    readonly availableAt: ExtraConfigColumn
    readonly leaseUntil: ExtraConfigColumn
    readonly id: ExtraConfigColumn
    readonly state: ExtraConfigColumn
  },
) => [
  index(`${prefix}_pending_idx`)
    .on(table.availableAt, table.id)
    .where(sql`${table.state} = 'pending'`),
  index(`${prefix}_lease_idx`)
    .on(table.leaseUntil, table.id)
    .where(sql`${table.state} = 'processing'`),
  index(`${prefix}_failed_idx`)
    .on(table.availableAt.desc(), table.id.desc())
    .where(sql`${table.state} = 'failed'`),
]

const inboxQueueChecks = (
  tableName: string,
  table: { readonly state: AnyPgColumn; readonly attempts: AnyPgColumn },
) => [
  check(`${tableName}_state_check`, sql`${table.state} in (${inboxStateList})`),
  check(`${tableName}_attempts_check`, sql`${table.attempts} >= 0`),
]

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

const defineEventInboxTable = (tableName: string, prefix: string) =>
  snakeCase.table(
    tableName,
    {
      id: uuid()
        .primaryKey()
        .default(sql`uuidv7()`),
      projectId: text().notNull(),
      eventId: text().notNull(),
      payload: jsonb().$type<typeof EventPayloadSchema.Encoded>().notNull(),
      receivedAt: timestamp({ withTimezone: true }).notNull(),
      state: text().notNull().default("pending"),
      ...leaseQueueColumns(),
    },
    (table) => [
      uniqueIndex(`${prefix}_project_event_idx`).on(table.projectId, table.eventId),
      foreignKey({
        name: `${prefix}_dedup_fk`,
        columns: [table.projectId, table.eventId],
        foreignColumns: [ingestDedup.projectId, ingestDedup.eventId],
      }).onDelete("restrict"),
      ...inboxQueueIndexes(prefix, table),
      ...inboxQueueChecks(tableName, table),
    ],
  )

export const errorInbox = defineEventInboxTable("ingest_error_inbox", "ingest_error")
export const transactionInbox = defineEventInboxTable(
  "ingest_transaction_inbox",
  "ingest_transaction",
)

export const eventInboxTable = (topic: EventTopic) =>
  topic === "transaction" ? transactionInbox : errorInbox

export const itemInbox = snakeCase.table(
  "ingest_item_inbox",
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    projectId: text().notNull(),
    itemType: text({ enum: INGEST_ITEM_TYPE_VALUES }).notNull(),
    payload: jsonb().$type<typeof IngestItemPayloadSchema.Encoded>().notNull(),
    blob: bytea(),
    receivedAt: timestamp({ withTimezone: true }).notNull(),
    state: text().notNull().default("pending"),
    ...leaseQueueColumns(),
  },
  (table) => [
    ...inboxQueueIndexes("ingest_item", table),
    ...inboxQueueChecks("ingest_item_inbox", table),
  ],
)

export const inboxColumns = createSelectSchema(errorInbox, {
  payload: () => EventPayloadSchema,
})
  .mapFields(Struct.pick(["id", "projectId", "eventId", "payload", "attempts"]))
  .check(
    Schema.makeFilter(
      ({ projectId, eventId, payload }) =>
        projectId === payload.event.project_id && eventId === payload.event.event.event_id,
    ),
  )

export const encodeInboxInsert = Schema.encodeEffect(
  createInsertSchema(errorInbox, {
    payload: () => EventPayloadSchema,
    receivedAt: () => epochSeconds,
  }),
)

export const itemInboxColumns = createSelectSchema(itemInbox, {
  payload: () => IngestItemPayloadSchema,
  blob: Schema.OptionFromNullOr(Schema.Uint8Array),
})
  .mapFields(Struct.pick(["id", "projectId", "itemType", "payload", "attempts", "blob"]))
  .check(
    Schema.makeFilter(
      ({ projectId, itemType, payload }) =>
        projectId === payload.projectId && itemType === payload.kind,
    ),
  )
