import {
  EventSchema,
  type Event,
  type ProjectEvent,
  type EventId,
  type RawEvent,
} from "@watchpost/events/interfaces"

import type { IssueId } from "@watchpost/issues/model"
import { type ProjectId } from "@watchpost/projects/model"
import type { Queryable } from "@watchpost/postgres"
import { and, asc, desc, eq, gte, lt, sql } from "drizzle-orm"
import { DateTime, Effect, Option, Schema } from "effect"
import {
  DuplicateEvent,
  StoreError,
  type EventMetadata,
  type StoredEvent,
  type IssueEventOptions,
  type IssueEventSelection,
  type ListOptions,
} from "../eventstore.ts"
import { EventSummarySchema } from "../model.ts"
import { getNode, putNode } from "./node.ts"
import { events } from "./schema.ts"

const unavailable = (cause: unknown) => new StoreError({ code: "Unavailable", cause })
const toEventEdge = (row: { eventId: EventId; release: string | null; timestamp: Date }) => ({
  eventId: row.eventId,
  release: Option.fromNullOr(row.release),
  timestamp: row.timestamp.getTime() / 1000,
})
const corrupt = (cause: unknown) => new StoreError({ code: "Corrupt", cause })
const decodeEvent = Schema.decodeUnknownEffect(EventSchema)

const toDate = (seconds: number): Date => DateTime.toDate(DateTime.makeUnsafe(seconds * 1000))

const userKey = (user: Event["user"]): string | null =>
  Option.fromUndefinedOr(user).pipe(
    Option.flatMap((value) =>
      Option.orElse(Option.fromUndefinedOr(value.id), () =>
        Option.orElse(Option.fromUndefinedOr(value.username), () =>
          Option.orElse(Option.fromUndefinedOr(value.email), () =>
            Option.fromUndefinedOr(value.ip_address),
          ),
        ),
      ),
    ),
    Option.getOrNull,
  )

export const insertEvent = Effect.fn("eventstore.insert")(function* (
  db: Queryable,
  event: ProjectEvent,
  metadata: EventMetadata,
) {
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
      userKey: userKey(event.event.user),
      issueId: metadata.issueId,
      receivedAt: toDate(metadata.receivedAt),
      configRevision: metadata.configRevision,
      grouping: metadata.grouping,
      title: metadata.title,
      location: Option.getOrNull(metadata.location),
    })
    .onConflictDoNothing({ target: [events.projectId, events.eventId] })
    .returning({ id: events.id })
    .pipe(Effect.mapError(unavailable))
  if (rows.length === 0) return yield* new DuplicateEvent({ eventId: event.event.event_id })
  yield* putNode(db, {
    projectId: event.project_id,
    eventId: event.event.event_id,
    raw: event.raw,
    timestamp: toDate(event.event.timestamp),
  })
  return yield* Effect.void
})

const eventConditions = (filters: Omit<IssueEventOptions, "eventId">) => [
  Option.match(filters.environment, {
    onNone: () => undefined,
    onSome: (environment) => eq(events.environment, environment),
  }),
  Option.match(filters.release, {
    onNone: () => undefined,
    onSome: (release) => eq(events.release, release),
  }),
  Option.match(filters.start, {
    onNone: () => undefined,
    onSome: (start) => gte(events.timestamp, toDate(start)),
  }),
  Option.match(filters.end, {
    onNone: () => undefined,
    onSome: (end) => lt(events.timestamp, toDate(end)),
  }),
]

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
        ...eventConditions(options),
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

const eventDetail = {
  eventId: events.eventId,
  issueId: events.issueId,
  receivedAt: events.receivedAt,
  configRevision: events.configRevision,
  grouping: events.grouping,
}

type StoredEventRow = Pick<typeof events.$inferSelect, keyof typeof eventDetail>

const toStoredEvent = (
  row: StoredEventRow,
  raw: RawEvent,
): Effect.Effect<StoredEvent, StoreError> =>
  decodeEvent(raw).pipe(
    Effect.mapError(corrupt),
    Effect.map((event): StoredEvent => ({
      event,
      raw,
      issue_id: row.issueId,
      received_at: row.receivedAt.getTime() / 1000,
      config_revision: row.configRevision,
      grouping: row.grouping,
    })),
  )

const loadStoredEvent = (
  db: Queryable,
  projectId: ProjectId,
  row: StoredEventRow,
): Effect.Effect<StoredEvent, StoreError> =>
  Effect.flatMap(getNode(db, projectId, row.eventId), (raw) =>
    Option.match(raw, {
      onNone: () => Effect.fail(new StoreError({ code: "NotFound", cause: row.eventId })),
      onSome: (node) => toStoredEvent(row, node),
    }),
  )

export const selectIssueEvent = Effect.fn("eventstore.selectIssueEvent")(function* (
  db: Queryable,
  projectId: ProjectId,
  issueId: IssueId,
  options: IssueEventOptions,
): Effect.fn.Return<IssueEventSelection, StoreError> {
  const scope = and(
    eq(events.projectId, projectId),
    eq(events.issueId, issueId),
    ...eventConditions(options),
  )
  const edge = (order: typeof asc, boundary?: ReturnType<typeof sql>) =>
    db
      .select({ eventId: events.eventId, release: events.release, timestamp: events.timestamp })
      .from(events)
      .where(and(scope, boundary))
      .orderBy(order(events.timestamp), order(events.eventId))
      .limit(1)
      .pipe(
        Effect.map((rows) => Option.fromUndefinedOr(rows[0])),
        Effect.mapError(unavailable),
      )
  const [first, latest] = yield* Effect.all([edge(asc), edge(desc)], { concurrency: 2 })
  const edges = { first: Option.map(first, toEventEdge), latest: Option.map(latest, toEventEdge) }
  const target = Option.orElse(options.eventId, () => Option.map(latest, (row) => row.eventId))
  if (Option.isNone(target)) {
    return { ...edges, selected: Option.none(), previous: Option.none(), next: Option.none() }
  }
  const [row] = yield* db
    .select({ ...eventDetail, timestamp: sql<string>`${events.timestamp}::text` })
    .from(events)
    .where(and(scope, eq(events.eventId, target.value)))
    .limit(1)
    .pipe(Effect.mapError(unavailable))
  if (row === undefined) {
    return yield* new StoreError({ code: "NotFound", cause: target.value })
  }
  const key = sql`(${row.timestamp}::timestamptz, ${target.value}::text)`
  const position = sql`(${events.timestamp}, ${events.eventId})`
  const [selected, previous, next] = yield* Effect.all(
    [
      loadStoredEvent(db, projectId, row),
      edge(desc, sql`${position} < ${key}`),
      edge(asc, sql`${position} > ${key}`),
    ],
    { concurrency: 3 },
  )
  return {
    ...edges,
    selected: Option.some(selected),
    previous: Option.map(previous, (entry) => entry.eventId),
    next: Option.map(next, (entry) => entry.eventId),
  }
})

export const getEvent = Effect.fn("eventstore.get")(function* (
  db: Queryable,
  projectId: ProjectId,
  eventId: EventId,
) {
  const rows = yield* db
    .select(eventDetail)
    .from(events)
    .where(and(eq(events.projectId, projectId), eq(events.eventId, eventId)))
    .limit(1)
    .pipe(Effect.mapError(unavailable))
  const row = rows[0]
  if (row === undefined) return yield* new StoreError({ code: "NotFound", cause: eventId })
  return yield* loadStoredEvent(db, projectId, row)
})
