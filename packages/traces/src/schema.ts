import { epochSeconds } from "@watchpost/postgres"
import { sql } from "drizzle-orm"
import { createInsertSchema } from "drizzle-orm/effect-schema"
import { boolean, index, jsonb, primaryKey, snakeCase, text, timestamp } from "drizzle-orm/pg-core"
import { Schema } from "effect"

const optionalString = Schema.OptionFromNullOr(Schema.String)

export const spans = snakeCase.table(
  "spans",
  {
    projectId: text().notNull(),
    traceId: text().notNull(),
    spanId: text().notNull(),
    parentSpanId: text(),
    transactionEventId: text().notNull(),
    isTransaction: boolean().notNull(),
    op: text(),
    description: text(),
    startTimestamp: timestamp({ withTimezone: true }).notNull(),
    endTimestamp: timestamp({ withTimezone: true }).notNull(),
    status: text(),
    tags: jsonb().$type<Readonly<Record<string, string>>>().notNull().default({}),
    measurements: jsonb().$type<Readonly<Record<string, number>>>().notNull().default({}),
    release: text(),
    environment: text(),
    userKey: text(),
    receivedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.traceId, table.spanId] }),
    index("spans_timeline_idx").on(
      table.projectId,
      table.traceId,
      table.startTimestamp,
      table.spanId,
    ),
    index("spans_transactions_start_idx")
      .on(table.projectId, table.startTimestamp, table.spanId)
      .where(sql`${table.isTransaction}`),
    index("spans_transactions_desc_start_idx")
      .on(table.projectId, table.description, table.startTimestamp)
      .where(sql`${table.isTransaction}`),
    index("spans_project_start_trace_idx").on(table.projectId, table.startTimestamp, table.traceId),
    index("spans_trace_id_start_idx").on(table.traceId, table.startTimestamp, table.spanId),
    index("spans_received_at_idx").on(table.receivedAt),
    index("spans_transaction_event_idx")
      .on(table.projectId, table.transactionEventId)
      .where(sql`${table.isTransaction}`),
  ],
)

export const encodeSpanInsert = Schema.encodeEffect(
  createInsertSchema(spans, {
    startTimestamp: () => epochSeconds,
    endTimestamp: () => epochSeconds,
    receivedAt: () => epochSeconds,
    parentSpanId: Schema.optionalKey(optionalString),
    op: Schema.optionalKey(optionalString),
    description: Schema.optionalKey(optionalString),
    status: Schema.optionalKey(optionalString),
    tags: () => Schema.Record(Schema.String, Schema.String),
    measurements: () => Schema.Record(Schema.String, Schema.Finite),
    release: Schema.optionalKey(optionalString),
    environment: Schema.optionalKey(optionalString),
    userKey: Schema.optionalKey(optionalString),
  }),
)
