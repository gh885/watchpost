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
import { Schema } from "effect"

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

const queueRowOverrides = {
  state: () => Schema.Literals(INBOX_STATE_VALUES),
  attempts: () => Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  receivedAt: () => epochSeconds,
  availableAt: () => epochSeconds,
} as const

const inboxRow = createSelectSchema(errorInbox, {
  payload: () => EventPayloadSchema,
  ...queueRowOverrides,
})

export const inboxColumns = Schema.Struct({
  ...inboxRow.fields,
  leaseToken: Schema.OptionFromNullOr(Schema.String),
  leaseUntil: Schema.OptionFromNullOr(epochSeconds),
})

export const encodeInboxInsert = Schema.encodeEffect(
  createInsertSchema(errorInbox, {
    payload: () => EventPayloadSchema,
    receivedAt: () => epochSeconds,
  }),
)

const itemInboxRow = createSelectSchema(itemInbox, {
  payload: () => IngestItemPayloadSchema,
  ...queueRowOverrides,
})

export const itemInboxColumns = Schema.Struct({
  id: itemInboxRow.fields.id,
  projectId: itemInboxRow.fields.projectId,
  itemType: itemInboxRow.fields.itemType,
  payload: itemInboxRow.fields.payload,
  receivedAt: itemInboxRow.fields.receivedAt,
  state: itemInboxRow.fields.state,
  attempts: itemInboxRow.fields.attempts,
  availableAt: itemInboxRow.fields.availableAt,
  leaseToken: Schema.OptionFromNullOr(Schema.String),
  leaseUntil: Schema.OptionFromNullOr(epochSeconds),
  lastError: itemInboxRow.fields.lastError,
})
