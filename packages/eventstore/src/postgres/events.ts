import { EventSchema, type EventId, type ProjectEvent, type ProjectId } from "@watchpost/interfaces"
import type { Queryable } from "@watchpost/postgres"
import { and, desc, eq, gte, lte, sql } from "drizzle-orm"
import { Effect, Schema } from "effect"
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
      timestamp: new Date(event.event.timestamp * 1000),
      type: event.event.type,
      level: event.event.level ?? null,
      platform: event.event.platform ?? null,
      environment: event.event.environment ?? null,
      release: event.event.release ?? null,
      traceId: event.event.contexts?.trace?.trace_id ?? null,
      issueId: metadata.issueId,
      receivedAt: new Date(metadata.receivedAt * 1000),
      configRevision: metadata.configRevision,
      grouping: metadata.grouping,
      title: metadata.title,
      location: metadata.location ?? null,
      payload,
    })
    .onConflictDoNothing({ target: [events.projectId, events.eventId] })
    .returning({ id: events.id })
    .pipe(Effect.mapError(unavailable))
  if (rows.length === 0) return yield* new DuplicateEvent({ eventId: event.event.event_id })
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
        options.issueId === undefined ? undefined : eq(events.issueId, options.issueId),
        options.environment === undefined ? undefined : eq(events.environment, options.environment),
        options.release === undefined ? undefined : eq(events.release, options.release),
        options.start === undefined
          ? undefined
          : gte(events.timestamp, new Date(options.start * 1000)),
        options.end === undefined ? undefined : lte(events.timestamp, new Date(options.end * 1000)),
        options.cursor === undefined
          ? undefined
          : sql`(${events.receivedAt}, ${events.id}) < (${new Date(options.cursor.timestamp)}, ${options.cursor.id}::uuid)`,
      ),
    )
    .orderBy(desc(events.receivedAt), desc(events.id))
    .limit(options.limit + 1)
    .pipe(Effect.mapError(unavailable))
  const selected = rows.slice(0, options.limit)
  const items = yield* Effect.forEach(selected, (row) =>
    Schema.decodeEffect(EventSummarySchema)({
      event_id: row.eventId,
      issue_id: row.issueId,
      type: row.type,
      level: row.level ?? undefined,
      environment: row.environment ?? undefined,
      release: row.release ?? undefined,
      timestamp: row.timestamp.getTime() / 1000,
      received_at: row.receivedAt.getTime() / 1000,
      title: row.title,
      location: row.location ?? undefined,
    }).pipe(Effect.mapError(corrupt)),
  )
  const last = selected.at(-1)
  return {
    items,
    nextCursor:
      rows.length > options.limit && last !== undefined
        ? { timestamp: last.receivedAt.getTime(), id: last.id }
        : undefined,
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
