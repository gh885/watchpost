import { CorruptError, NotFoundError, UnavailableError, withCause } from "@watchpost/model"
import { eventColumns } from "@watchpost/events"
import type { ProjectEvent, EventId, RawEvent } from "@watchpost/events/interfaces"

import type { IssueId } from "@watchpost/issues/model"
import { epochOf, toDate, type Queryable } from "@watchpost/postgres"
import { and, asc, desc, eq, gte, lt, sql } from "drizzle-orm"
import { Effect, Option, Schema } from "effect"
import {
  DuplicateEvent,
  type EventMetadata,
  type IssueEventOptions,
  type IssueEventSelection,
  type ListOptions,
  type StoreError,
  type StoredEvent,
} from "../eventstore.ts"
import { EventSummarySchema, StoredEventSchema } from "../model.ts"
import { getNode, putNode } from "./node.ts"
import { encodeEventInsert, eventEdgeColumns, events } from "./schema.ts"

const unavailable = (cause: unknown) => withCause(new UnavailableError(), cause)
const corrupt = (cause: unknown) => withCause(new CorruptError(), cause)

const decodeEventEdge = Schema.decodeUnknownEffect(eventEdgeColumns)
const decodeEventSummary = Schema.decodeUnknownEffect(EventSummarySchema)
const decodeStoredEvent = Schema.decodeUnknownEffect(StoredEventSchema)

export const insertEvent = Effect.fn("eventstore.insert")(function* (
  db: Queryable,
  event: ProjectEvent,
  metadata: EventMetadata,
) {
  const columns = eventColumns(event.raw)
  const values = yield* encodeEventInsert({
    projectId: event.project_id,
    eventId: event.event.event_id,
    timestamp: event.event.timestamp,
    type: event.event.type,
    level: Option.fromUndefinedOr(event.event.level),
    platform: Option.fromUndefinedOr(event.event.platform),
    environment: Option.fromUndefinedOr(event.event.environment),
    release: Option.fromUndefinedOr(event.event.release),
    traceId: Option.fromUndefinedOr(event.event.contexts?.trace?.trace_id),
    transaction: columns.transaction,
    userKey: columns.user,
    os: columns.os,
    browser: columns.browser,
    device: columns.device,
    url: columns.url,
    issueId: metadata.issueId,
    receivedAt: metadata.receivedAt,
    configRevision: metadata.configRevision,
    grouping: metadata.grouping,
    title: metadata.title,
    location: metadata.location,
  }).pipe(Effect.mapError(corrupt))
  const rows = yield* db
    .insert(events)
    .values(values)
    .onConflictDoNothing({ target: [events.projectId, events.eventId] })
    .returning({ id: events.id })
    .pipe(Effect.mapError(unavailable))
  if (rows.length === 0) return yield* new DuplicateEvent({ eventId: event.event.event_id })
  yield* putNode(db, {
    projectId: event.project_id,
    eventId: event.event.event_id,
    raw: event.raw,
    receivedAt: toDate(metadata.receivedAt),
  })
  return yield* Effect.void
})

export const writeEventBody = Effect.fn("eventstore.writeBody")(function* (
  db: Queryable,
  event: ProjectEvent,
  receivedAt: number,
) {
  yield* putNode(db, {
    projectId: event.project_id,
    eventId: event.event.event_id,
    raw: event.raw,
    receivedAt: toDate(receivedAt),
  })
})

export const pruneEvents = Effect.fn("eventstore.pruneEvents")(function* (
  db: Queryable,
  before: Date,
  batchSize: number,
) {
  let removed = 0
  for (;;) {
    const result = yield* db
      .delete(events)
      .where(
        sql`ctid = any(array(select ctid from ${events} where ${events.receivedAt} < ${before} limit ${batchSize}))`,
      )
      .pipe(Effect.mapError(unavailable))
    const deleted = result.rowCount ?? 0
    removed += deleted
    if (deleted < batchSize) return removed
  }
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
  projectId: string,
  options: ListOptions,
) {
  const rows = yield* db
    .select({
      id: events.id,
      event_id: events.eventId,
      issue_id: events.issueId,
      type: events.type,
      level: events.level,
      environment: events.environment,
      release: events.release,
      timestamp: epochOf(events.timestamp),
      received_at: epochOf(events.receivedAt),
      title: events.title,
      location: events.location,
      transaction: events.transaction,
      user_key: events.userKey,
      os: events.os,
      browser: events.browser,
      device: events.device,
      url: events.url,
      trace_id: events.traceId,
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
  const items = yield* Effect.forEach(selected, (row) => decodeEventSummary(row), {
    concurrency: 1,
  }).pipe(Effect.mapError(corrupt))
  const last = selected.at(-1)
  return {
    items,
    nextCursor:
      rows.length > options.limit && last !== undefined
        ? Option.some({ timestamp: last.received_at * 1000, id: last.id })
        : Option.none(),
  }
})

const storedEventHeader = {
  issue_id: events.issueId,
  received_at: epochOf(events.receivedAt),
  config_revision: events.configRevision,
  grouping: events.grouping,
}

const loadStoredEvent = (
  db: Queryable,
  projectId: string,
  row: {
    readonly issue_id: string
    readonly received_at: number
    readonly config_revision: number
    readonly grouping: StoredEvent["grouping"]
  },
  eventId: EventId,
): Effect.Effect<StoredEvent, StoreError> =>
  Effect.flatMap(getNode(db, projectId, eventId), (raw): Effect.Effect<StoredEvent, StoreError> =>
    Option.match(raw, {
      onNone: () => Effect.fail(withCause(new NotFoundError(), eventId)),
      onSome: (node: RawEvent) =>
        decodeStoredEvent({ ...row, event: node, raw: node }).pipe(Effect.mapError(corrupt)),
    }),
  )

export const selectIssueEvent = Effect.fn("eventstore.selectIssueEvent")(function* (
  db: Queryable,
  projectId: string,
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
        Effect.mapError(unavailable),
        Effect.flatMap((rows) =>
          Option.match(Option.fromUndefinedOr(rows[0]), {
            onNone: () => Effect.succeedNone,
            onSome: (row) => decodeEventEdge(row).pipe(Effect.mapError(corrupt), Effect.asSome),
          }),
        ),
      )
  const [first, latest] = yield* Effect.all([edge(asc), edge(desc)], { concurrency: 2 })
  const edges = { first, latest }
  const target = Option.orElse(options.eventId, () => Option.map(latest, (row) => row.eventId))
  if (Option.isNone(target)) {
    return { ...edges, selected: Option.none(), previous: Option.none(), next: Option.none() }
  }
  const [row] = yield* db
    .select({ ...storedEventHeader, timestamp: sql<string>`${events.timestamp}::text` })
    .from(events)
    .where(and(scope, eq(events.eventId, target.value)))
    .limit(1)
    .pipe(Effect.mapError(unavailable))
  if (row === undefined) {
    return yield* withCause(new NotFoundError(), target.value)
  }
  const key = sql`(${row.timestamp}::timestamptz, ${target.value}::text)`
  const position = sql`(${events.timestamp}, ${events.eventId})`
  const [selected, previous, next] = yield* Effect.all(
    [
      loadStoredEvent(db, projectId, row, target.value),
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
  projectId: string,
  eventId: EventId,
) {
  const rows = yield* db
    .select(storedEventHeader)
    .from(events)
    .where(and(eq(events.projectId, projectId), eq(events.eventId, eventId)))
    .limit(1)
    .pipe(Effect.mapError(unavailable))
  const row = rows[0]
  if (row === undefined) return yield* withCause(new NotFoundError(), eventId)
  return yield* loadStoredEvent(db, projectId, row, eventId)
})
