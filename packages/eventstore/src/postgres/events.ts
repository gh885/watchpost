import { EventSchema, type ProjectEvent, type EventId } from "@watchpost/events/interfaces"

import { type ProjectId } from "@watchpost/projects/model"
import type { Queryable } from "@watchpost/postgres"
import { and, desc, eq, gte, lt, sql } from "drizzle-orm"
import { DateTime, Effect, Option, Schema } from "effect"
import {
  DuplicateEvent,
  EventSummarySchema,
  StoredEventSchema,
  StoreError,
  type EventMetadata,
  type ListOptions,
} from "../eventstore.ts"
import { events } from "./schema.ts"

const unavailable = (cause: unknown) => new StoreError({ code: "Unavailable", cause })
const corrupt = (cause: unknown) => new StoreError({ code: "Corrupt", cause })
const encodeEvent = Schema.encodeEffect(EventSchema)

const toDate = (seconds: number): Date => DateTime.toDate(DateTime.makeUnsafe(seconds * 1000))

export const insertEvent = Effect.fn("eventstore.insert")(function* (
  db: Queryable,
  event: ProjectEvent,
  metadata: EventMetadata,
) {
  const payload = yield* encodeEvent(event.event).pipe(Effect.mapError(corrupt))
  const rows = yield* db
    .insert(events)
    .values({
      projectId: event.project_id,
      eventId: event.event.event_id,
      timestamp: toDate(event.event.timestamp),
      type: event.event.type,
      level: event.event.level ?? null,
      platform: event.event.platform ?? null,
      environment: event.event.environment ?? null,
      release: event.event.release ?? null,
      traceId: event.event.contexts?.trace?.trace_id ?? null,
      issueId: metadata.issueId,
      receivedAt: toDate(metadata.receivedAt),
      configRevision: metadata.configRevision,
      grouping: metadata.grouping,
      title: metadata.title,
      location: Option.getOrNull(metadata.location),
      payload,
    })
    .onConflictDoNothing({ target: [events.projectId, events.eventId] })
    .returning({ id: events.id })
    .pipe(Effect.mapError(unavailable))
  if (rows.length === 0) return yield* new DuplicateEvent({ eventId: event.event.event_id })
  return yield* Effect.void
})

export const listEvents = Effect.fn("eventstore.list")(function* (
  db: Queryable,
  projectId: ProjectId,
  options: ListOptions,
) {
  const rows = yield* db
    .select({
      id: events.id,
      eventId: events.eventId,
      issueId: events.issueId,
      type: events.type,
      level: events.level,
      environment: events.environment,
      release: events.release,
      timestamp: events.timestamp,
      receivedAt: events.receivedAt,
      title: events.title,
      location: events.location,
    })
    .from(events)
    .where(
      and(
        eq(events.projectId, projectId),
        Option.match(options.issueId, {
          onNone: () => undefined,
          onSome: (issueId) => eq(events.issueId, issueId),
        }),
        Option.match(options.environment, {
          onNone: () => undefined,
          onSome: (environment) => eq(events.environment, environment),
        }),
        Option.match(options.release, {
          onNone: () => undefined,
          onSome: (release) => eq(events.release, release),
        }),
        Option.match(options.start, {
          onNone: () => undefined,
          onSome: (start) => gte(events.timestamp, new Date(start * 1000)),
        }),
        Option.match(options.end, {
          onNone: () => undefined,
          onSome: (end) => lt(events.timestamp, new Date(end * 1000)),
        }),
        Option.match(options.cursor, {
          onNone: () => undefined,
          onSome: (cursor) =>
            sql`(${events.receivedAt}, ${events.id}) < (${new Date(cursor.timestamp)}, ${cursor.id}::uuid)`,
        }),
      ),
    )
    .orderBy(desc(events.receivedAt), desc(events.id))
    .limit(options.limit + 1)
    .pipe(Effect.mapError(unavailable))
  const selected = rows.slice(0, options.limit)
  const items = yield* Effect.forEach(
    selected,
    (row) =>
      Schema.decodeEffect(EventSummarySchema)({
        event_id: row.eventId,
        issue_id: row.issueId,
        type: row.type,
        level: row.level,
        environment: row.environment,
        release: row.release,
        timestamp: row.timestamp.getTime() / 1000,
        received_at: row.receivedAt.getTime() / 1000,
        title: row.title,
        location: row.location,
      }).pipe(Effect.mapError(corrupt)),
    { concurrency: 1 },
  )
  const last = selected.at(-1)
  return {
    items,
    nextCursor:
      rows.length > options.limit && last !== undefined
        ? Option.some({ timestamp: last.receivedAt.getTime(), id: last.id })
        : Option.none(),
  }
})

export const getEvent = Effect.fn("eventstore.get")(function* (
  db: Queryable,
  projectId: ProjectId,
  eventId: EventId,
) {
  const rows = yield* db
    .select({
      payload: events.payload,
      issueId: events.issueId,
      receivedAt: events.receivedAt,
      configRevision: events.configRevision,
      grouping: events.grouping,
    })
    .from(events)
    .where(and(eq(events.projectId, projectId), eq(events.eventId, eventId)))
    .limit(1)
    .pipe(Effect.mapError(unavailable))
  const row = rows[0]
  if (row === undefined) return yield* new StoreError({ code: "NotFound", cause: eventId })
  return yield* Schema.decodeEffect(StoredEventSchema)({
    event: row.payload,
    issue_id: row.issueId,
    received_at: row.receivedAt.getTime() / 1000,
    config_revision: row.configRevision,
    grouping: row.grouping,
  }).pipe(Effect.mapError(corrupt))
})
