import { eventColumns } from "@watchpost/events"
import type { EventId, RawEvent } from "@watchpost/events/interfaces"
import { NotFoundError } from "@watchpost/failure"
import {
  Db,
  atDatabase,
  atDecode,
  deleteInBatches,
  epochOf,
  slicePage,
  toDate,
  whenSome,
  type Queryable,
} from "@watchpost/postgres"
import { and, asc, desc, eq, gte, lt, sql } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"

import { getNode, putNode } from "../nodes/postgres.ts"
import { eventNodes } from "../nodes/tables.ts"
import { DuplicateEvent, EventStore, type IssueEventOptions, type StoreError } from "../service.ts"
import { EventSummarySchema, StoredEventSchema, type StoredEvent } from "./model.ts"
import { encodeEventInsert, eventEdgeColumns, events } from "./tables.ts"

const decodeEventEdge = Schema.decodeUnknownEffect(eventEdgeColumns)
const decodeEventSummaries = Schema.decodeUnknownEffect(Schema.Array(EventSummarySchema))
const decodeStoredEvent = Schema.decodeUnknownEffect(StoredEventSchema)

const eventConditions = (filters: Omit<IssueEventOptions, "eventId">) => [
  whenSome(filters.environment, (environment) => eq(events.environment, environment)),
  whenSome(filters.release, (release) => eq(events.release, release)),
  whenSome(filters.start, (start) => gte(events.timestamp, toDate(start))),
  whenSome(filters.end, (end) => lt(events.timestamp, toDate(end))),
]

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
      onNone: () => Effect.fail(new NotFoundError()),
      onSome: (node: RawEvent) =>
        decodeStoredEvent({ ...row, event: node, raw: node }).pipe(atDecode),
    }),
  )

export const eventStoreLayer = Layer.succeed(
  EventStore,
  EventStore.of({
    insert: Effect.fn("EventStore.insert")(function* (event, metadata) {
      const db = yield* Db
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
      }).pipe(atDecode)
      const rows = yield* db
        .insert(events)
        .values(values)
        .onConflictDoNothing({ target: [events.projectId, events.eventId] })
        .returning({ id: events.id })
        .pipe(atDatabase)
      if (rows.length === 0) return yield* new DuplicateEvent({ eventId: event.event.event_id })
      yield* putNode(db, {
        projectId: event.project_id,
        eventId: event.event.event_id,
        raw: event.raw,
        receivedAt: toDate(metadata.receivedAt),
      })
      return yield* Effect.void
    }),
    list: Effect.fn("EventStore.list")(function* (projectId, options) {
      const rows = yield* (yield* Db)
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
            whenSome(options.issueId, (issueId) => eq(events.issueId, issueId)),
            ...eventConditions(options),
            whenSome(
              options.cursor,
              (cursor) =>
                sql`(${events.receivedAt}, ${events.id}) < (${new Date(cursor.timestamp)}, ${cursor.id}::uuid)`,
            ),
          ),
        )
        .orderBy(desc(events.receivedAt), desc(events.id))
        .limit(options.limit + 1)
        .pipe(atDatabase)
      const page = slicePage(rows, options.limit, (last) => ({
        timestamp: last.received_at * 1000,
        id: last.id,
      }))
      return {
        items: yield* decodeEventSummaries(page.items).pipe(atDecode),
        nextCursor: page.nextCursor,
      }
    }),
    selectIssueEvent: Effect.fn("EventStore.selectIssueEvent")(
      function* (projectId, issueId, options) {
        const db = yield* Db
        const scope = and(
          eq(events.projectId, projectId),
          eq(events.issueId, issueId),
          ...eventConditions(options),
        )
        const edge = (order: typeof asc, boundary?: ReturnType<typeof sql>) =>
          db
            .select({
              eventId: events.eventId,
              release: events.release,
              timestamp: events.timestamp,
            })
            .from(events)
            .where(and(scope, boundary))
            .orderBy(order(events.timestamp), order(events.eventId))
            .limit(1)
            .pipe(
              atDatabase,
              Effect.flatMap(([row]) =>
                row === undefined
                  ? Effect.succeedNone
                  : decodeEventEdge(row).pipe(atDecode, Effect.asSome),
              ),
            )
        const [first, latest] = yield* Effect.all([edge(asc), edge(desc)], { concurrency: 2 })
        const target = Option.orElse(options.eventId, () =>
          Option.map(latest, (row) => row.eventId),
        )
        if (Option.isNone(target)) {
          return {
            first,
            latest,
            selected: Option.none(),
            previous: Option.none(),
            next: Option.none(),
          }
        }
        const [row] = yield* db
          .select({ ...storedEventHeader, timestamp: sql<string>`${events.timestamp}::text` })
          .from(events)
          .where(and(scope, eq(events.eventId, target.value)))
          .limit(1)
          .pipe(atDatabase)
        if (row === undefined) return yield* new NotFoundError()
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
          first,
          latest,
          selected: Option.some(selected),
          previous: Option.map(previous, (entry) => entry.eventId),
          next: Option.map(next, (entry) => entry.eventId),
        }
      },
    ),
    get: Effect.fn("EventStore.get")(function* (projectId, eventId) {
      const db = yield* Db
      const [row] = yield* db
        .select(storedEventHeader)
        .from(events)
        .where(and(eq(events.projectId, projectId), eq(events.eventId, eventId)))
        .limit(1)
        .pipe(atDatabase)
      if (row === undefined) return yield* new NotFoundError()
      return yield* loadStoredEvent(db, projectId, row, eventId)
    }),
    writeBody: Effect.fn("EventStore.writeBody")(function* (event, receivedAt) {
      yield* putNode(yield* Db, {
        projectId: event.project_id,
        eventId: event.event.event_id,
        raw: event.raw,
        receivedAt: toDate(receivedAt),
      })
    }),
    prune: Effect.fn("EventStore.prune")(function* (before, batchSize) {
      const db = yield* Db
      const eventsCount = yield* deleteInBatches(
        db,
        events,
        lt(events.receivedAt, before),
        batchSize,
      )
      const nodesCount = yield* deleteInBatches(
        db,
        eventNodes,
        lt(eventNodes.receivedAt, before),
        batchSize,
      )
      return { events: eventsCount, nodes: nodesCount }
    }),
  }),
)
