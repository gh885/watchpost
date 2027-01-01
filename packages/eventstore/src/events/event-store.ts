import { eventColumns } from "@watchpost/events"
import {
  EventSchema,
  type EventId,
  type Location,
  type ProjectEvent,
  type RawEvent,
  SPAN_ID_PATTERN,
} from "@watchpost/events/interfaces"
import {
  type CorruptError,
  type InvalidError,
  NotFoundError,
  type UnavailableError,
} from "@watchpost/failure"
import type { IssueId } from "@watchpost/issues"
import {
  Db,
  TxDb,
  atDatabase,
  atDecode,
  decodeFirst,
  decodeMsCursorPage,
  decodeRow,
  decodeRows,
  deleteInBatches,
  epochOf,
  inOrEq,
  msCursorBefore,
  msCursorEpoch,
  msOrderDesc,
  nowEpochSeconds,
  toDate,
  whenSome,
  type Queryable,
} from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { parseEventSearch, searchParseError } from "@watchpost/search"
import type { Cursor, Page } from "@watchpost/wire"
import { and, asc, desc, eq, gte, inArray, lt, sql } from "drizzle-orm"
import { Context, Effect, Option, Schema, Layer, Result } from "effect"

import { compressNode, getNode, putNode } from "../nodes/nodes.ts"
import { eventNodes } from "../nodes/schema.ts"
import {
  type EventSummary,
  type Grouping,
  type StoredEvent,
  type TraceError,
  EventSummarySchema,
  StoredEventSchema,
  TraceErrorSchema,
} from "./model.ts"
import { encodeEventInsert, eventEdgeColumns, events } from "./schema.ts"
import { eventSearchCondition } from "./search-conditions.ts"

export type StoreError = CorruptError | InvalidError | NotFoundError | UnavailableError

export class DuplicateEvent extends Schema.TaggedError<
  DuplicateEvent,
  { readonly brand: unique symbol }
>()("DuplicateEvent", { eventId: EventSchema.fields.event_id }) {}

export type EventMetadata = {
  readonly issueId: IssueId
  readonly receivedAt: number
  readonly configRevision: number
  readonly title: string
  readonly location: Option.Option<Location>
  readonly grouping: Grouping
  readonly compressedRaw?: Uint8Array
}

export type IssueEventEdge = Pick<EventSummary, "release" | "timestamp"> & {
  readonly eventId: EventSummary["event_id"]
}

export type IssueEventSelection = {
  readonly first: Option.Option<IssueEventEdge>
  readonly latest: Option.Option<IssueEventEdge>
  readonly selected: Option.Option<StoredEvent>
  readonly previous: Option.Option<EventId>
  readonly next: Option.Option<EventId>
}

export type EventFilters = {
  readonly environment: Option.Option<string>
  readonly release: Option.Option<string>
  readonly start: Option.Option<number>
  readonly end: Option.Option<number>
  readonly query: Option.Option<string>
}

export type ListOptions = EventFilters & {
  readonly limit: number
  readonly cursor: Option.Option<Cursor>
  readonly issueId: Option.Option<IssueId>
}

export type IssueEventOptions = EventFilters & { readonly eventId: Option.Option<EventId> }

const decodeEventEdgeFirst = decodeFirst(eventEdgeColumns)
const decodeEventSummaries = decodeRows(EventSummarySchema)
const decodeStoredEvent = decodeRow(StoredEventSchema)
const decodeTraceErrors = decodeRows(TraceErrorSchema)
const TRACE_ERROR_LIMIT = 1000

type EventConditionFilters = Pick<EventFilters, "environment" | "release" | "start" | "end">

const eventConditions = (filters: EventConditionFilters) => [
  whenSome(filters.environment, (environment) => eq(events.environment, environment)),
  whenSome(filters.release, (release) => eq(events.release, release)),
  whenSome(filters.start, (start) => gte(events.timestamp, toDate(start))),
  whenSome(filters.end, (end) => lt(events.timestamp, toDate(end))),
]

const eventSearchFilter = Effect.fnUntraced(function* (options: EventFilters) {
  const referenceDate = toDate(
    Option.isSome(options.end) ? options.end.value : yield* nowEpochSeconds,
  )
  const search = parseEventSearch(options.query)
  if (Result.isFailure(search)) return yield* searchParseError(search.failure)
  return eventSearchCondition(search.success.expression, referenceDate)
})

const projectIdsCondition = (projectIds: readonly string[]) => inOrEq(events.projectId, projectIds)

const storedEventHeader = {
  issue_id: events.issueId,
  received_at: epochOf(events.receivedAt),
  config_revision: events.configRevision,
  grouping: events.grouping,
}

const loadStoredEvent = Effect.fnUntraced(function* (
  db: Queryable,
  projectId: string,
  row: {
    readonly issue_id: string
    readonly received_at: number
    readonly config_revision: number
    readonly grouping: StoredEvent["grouping"]
  },
  eventId: EventId,
) {
  const node = yield* getNode(db, projectId, eventId)
  if (Option.isNone(node)) return yield* new NotFoundError()
  return yield* decodeStoredEvent({ ...row, event: node.value, raw: node.value })
})

/** @effect-expect-leaking Db */
export class EventStore extends Context.Service<
  EventStore,
  {
    readonly insert: (
      event: ProjectEvent,
      metadata: EventMetadata,
    ) => Effect.Effect<void, StoreError | DuplicateEvent, TxDb>
    readonly list: (
      projectId: ProjectId,
      options: ListOptions,
    ) => Effect.Effect<Page<EventSummary>, StoreError, Db>
    readonly selectIssueEvent: (
      projectId: ProjectId,
      issueId: IssueId,
      options: IssueEventOptions,
    ) => Effect.Effect<IssueEventSelection, StoreError, Db>
    readonly get: (
      projectId: ProjectId,
      eventId: EventId,
    ) => Effect.Effect<StoredEvent, StoreError, Db>
    readonly listByTrace: (
      projectIds: readonly ProjectId[],
      traceId: string,
    ) => Effect.Effect<readonly TraceError[], StoreError, Db>
    readonly countByTraces: (
      projectIds: readonly ProjectId[],
      traceIds: readonly string[],
    ) => Effect.Effect<Readonly<Record<string, number>>, StoreError, Db>
    readonly compressBody: (raw: RawEvent) => Effect.Effect<Uint8Array, CorruptError>
    readonly writeBody: (
      event: ProjectEvent,
      receivedAt: number,
      compressedRaw?: Uint8Array,
    ) => Effect.Effect<void, StoreError, Db>
    readonly prune: (
      before: Date,
      batchSize: number,
    ) => Effect.Effect<{ readonly events: number; readonly nodes: number }, StoreError, Db>
  }
>()("watchpost/eventstore/EventStore") {
  static readonly layer = Layer.succeed(
    EventStore,
    EventStore.of({
      insert: Effect.fn("EventStore.insert")(function* (event, metadata) {
        const db = yield* TxDb
        const columns = eventColumns(event.raw)
        const spanId = Option.fromUndefinedOr(event.event.contexts?.trace?.span_id).pipe(
          Option.map((value) => value.toLowerCase()),
          Option.filter((value) => SPAN_ID_PATTERN.test(value)),
        )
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
          spanId,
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
          tags: columns.tags,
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
          ...(metadata.compressedRaw !== undefined ? { compressed: metadata.compressedRaw } : {}),
        })
        return undefined
      }),
      list: Effect.fn("EventStore.list")(function* (projectId, options) {
        const searchFilter = yield* eventSearchFilter(options)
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
            cursorAt: msCursorEpoch(events.receivedAt),
          })
          .from(events)
          .where(
            and(
              eq(events.projectId, projectId),
              whenSome(options.issueId, (issueId) => eq(events.issueId, issueId)),
              ...eventConditions(options),
              searchFilter,
              whenSome(options.cursor, (cursor) =>
                msCursorBefore(events.receivedAt, events.id, cursor.timestamp, cursor.id),
              ),
            ),
          )
          .orderBy(...msOrderDesc(events.receivedAt, events.id))
          .limit(options.limit + 1)
          .pipe(atDatabase)
        return yield* decodeMsCursorPage(rows, options.limit, decodeEventSummaries)
      }),
      selectIssueEvent: Effect.fn("EventStore.selectIssueEvent")(
        function* (projectId, issueId, options) {
          const db = yield* Db
          const searchFilter = yield* eventSearchFilter(options)
          const scope = and(
            eq(events.projectId, projectId),
            eq(events.issueId, issueId),
            ...eventConditions(options),
            searchFilter,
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
              .pipe(atDatabase, Effect.flatMap(decodeEventEdgeFirst))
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
      listByTrace: Effect.fn("EventStore.listByTrace")(
        function* (projectIds, traceId): Effect.fn.Return<readonly TraceError[], StoreError, Db> {
          if (projectIds.length === 0) return []
          const rows = yield* (yield* Db)
            .select({
              project_id: events.projectId,
              event_id: events.eventId,
              issue_id: events.issueId,
              title: events.title,
              level: events.level,
              timestamp: epochOf(events.timestamp),
              transaction: events.transaction,
              span_id: events.spanId,
            })
            .from(events)
            .where(and(projectIdsCondition(projectIds), eq(events.traceId, traceId)))
            .orderBy(asc(events.timestamp), asc(events.eventId), asc(events.projectId))
            .limit(TRACE_ERROR_LIMIT)
            .pipe(atDatabase)
          return yield* decodeTraceErrors(rows)
        },
      ),
      countByTraces: Effect.fn("EventStore.countByTraces")(function* (projectIds, traceIds) {
        if (projectIds.length === 0 || traceIds.length === 0) return {}
        const rows = yield* (yield* Db)
          .select({
            traceId: events.traceId,
            count: sql<number>`count(*)::int`.mapWith(Number),
          })
          .from(events)
          .where(and(projectIdsCondition(projectIds), inArray(events.traceId, [...traceIds])))
          .groupBy(events.traceId)
          .pipe(atDatabase)
        const counts: Record<string, number> = {}
        for (const row of rows) {
          if (row.traceId !== null) counts[row.traceId] = row.count
        }
        return counts
      }),
      compressBody: compressNode,
      writeBody: Effect.fn("EventStore.writeBody")(function* (event, receivedAt, compressedRaw) {
        yield* putNode(yield* Db, {
          projectId: event.project_id,
          eventId: event.event.event_id,
          raw: event.raw,
          receivedAt: toDate(receivedAt),
          ...(compressedRaw !== undefined ? { compressed: compressedRaw } : {}),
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
}
