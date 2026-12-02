import { EventSchema, type Event } from "@watchpost/interfaces";
import { Effect, Schema } from "effect";
import { index, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { StoreError } from "../eventstore.ts";

export const events = pgTable(
  "events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: text("project_id").notNull(),
    eventId: text("event_id").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    timestamp: timestamp("timestamp", { withTimezone: true }).notNull(),
    type: text("type").notNull(),
    level: text("level"),
    platform: text("platform"),
    environment: text("environment"),
    release: text("release"),
    traceId: text("trace_id"),
    issueId: uuid("issue_id"),
    payload: jsonb("payload").$type<Event>().notNull(),
  },
  (table) => [
    uniqueIndex("events_project_event_id_idx").on(table.projectId, table.eventId),
    index("events_project_received_at_idx").on(table.projectId, table.receivedAt.desc()),
    index("events_project_environment_received_at_idx").on(
      table.projectId,
      table.environment,
      table.receivedAt.desc(),
    ),
    index("events_trace_id_idx").on(table.traceId),
    index("events_project_issue_received_at_idx").on(
      table.projectId,
      table.issueId,
      table.receivedAt.desc(),
    ),
  ],
);

const decodePayload = Schema.decodeUnknownEffect(EventSchema);

export const decodeStoredEvent = (payload: unknown): Effect.Effect<Event, StoreError> =>
  decodePayload(payload).pipe(
    Effect.mapError((cause) => new StoreError({ code: "Corrupt", cause })),
  );
