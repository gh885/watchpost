import {
  DuplicateEvent,
  SPAN_ID_PATTERN,
  eventColumns,
  type EventId,
  type Location,
  type ProjectEvent,
  type RawEvent,
} from "@watchpost/events"
import {
  type CorruptError,
  type InvalidError,
  NotFoundError,
  type UnavailableError,
} from "@watchpost/failure"
import {
  Db,
  TxDb,
  atDatabase,
  atDecode,
  decodeFirst,
  decodeMsCursorPage,
  decodeRow,
  decodeRows,
  deleteBatch,
  deleteInBatches,
  type Queryable,
  epochOf,
  inOrEq,
  msCursorBefore,
  msCursorEpoch,
  msOrderDesc,
  nowEpochSeconds,
  toDate,
  whenSome,
} from "@watchpost/postgres"
import { parseEventSearch, searchParseError } from "@watchpost/search"
import { transactionRoot } from "@watchpost/traces/db"
import type { Cursor, Page, IssueId, ProjectId } from "@watchpost/wire"
import { and, asc, desc, eq, gte, inArray, lt, notExists, sql } from "drizzle-orm"
import type { AnyPgColumn } from "drizzle-orm/pg-core"
import type { SelectResultFields } from "drizzle-orm/query-builders/select.types"
import { Context, Effect, Option, Layer, Result } from "effect"

import { compressNode, decompressNode, putNode } from "../nodes/nodes.ts"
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

const eventKey = (projectId: ProjectId | AnyPgColumn, eventId: EventId | AnyPgColumn) =>
  and(eq(events.projectId, projectId), eq(events.eventId, eventId))

const nodeKey = eventKey(eventNodes.projectId, eventNodes.eventId)

const unreferenced = (
  db: Queryable,
  projectId: ProjectId | AnyPgColumn,
  eventId: EventId | AnyPgColumn,
) => {
  const indexed = db
    .select({ one: sql`1` })
    .from(events)
    .where(eventKey(projectId, eventId))
  const roots = transactionRoot(db, projectId, eventId)
  return sql`${notExists(indexed)} and ${notExists(roots)}`
}

export const deleteIssueEvents = Effect.fn("eventstore.deleteIssueEvents")(function* (
  projectId: ProjectId,
  issueId: IssueId,
  batchSize: number,
) {
  const db = yield* TxDb
  const target = sql`${events.projectId} = ${projectId} and ${events.issueId} = ${issueId}`
  const orphan = unreferenced(db, eventNodes.projectId, eventNodes.eventId)
  let size = batchSize
  while (size > 0 && size === batchSize) {
    const removed = yield* deleteBatch(db, events, target, batchSize)
      .returning({ eventId: events.eventId })
      .pipe(atDatabase)
    size = removed.length
    if (size === 0) break
    yield* db
      .delete(eventNodes)
      .where(
        and(
          eq(eventNodes.projectId, projectId),
          inArray(
            eventNodes.eventId,
            removed.map((row) => row.eventId),
          ),
          orphan,
        ),
      )
      .pipe(atDatabase)
  }
})

const insertBody = Effect.fn("EventStore.insertBody")(function* (
  event: ProjectEvent,
  receivedAt: number,
  compressedRaw?: Uint8Array,
) {
  const db = yield* TxDb
  const {
    project_id: projectId,
    event: { event_id: eventId },
  } = event
  const inserted = yield* putNode(
    db,
    event,
    toDate(receivedAt),
    compressedRaw,
    unreferenced(db, projectId, eventId),
  )
  if (!inserted) return yield* new DuplicateEvent({ eventId })
  return undefined
})

const storedEventProjection = {
  issue_id: events.issueId,
  received_at: epochOf(events.receivedAt),
  config_revision: events.configRevision,
  grouping: events.grouping,
  data: eventNodes.data,
}

const loadStoredEvent = Effect.fnUntraced(function* (
  row: SelectResultFields<typeof storedEventProjection>,
) {
  const raw = yield* decompressNode(row.data)
  return yield* decodeStoredEvent({ ...row, event: raw, raw })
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
    readonly insertBody: (
      event: ProjectEvent,
      receivedAt: number,
      compressedRaw: Uint8Array,
    ) => Effect.Effect<void, StoreError | DuplicateEvent, TxDb>
    readonly restoreBody: (
      event: ProjectEvent,
      compressedRaw?: Uint8Array,
    ) => Effect.Effect<void, StoreError, TxDb>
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
        yield* insertBody(event, metadata.receivedAt, metadata.compressedRaw)
        const rows = yield* db
          .insert(events)
          .values(values)
          .onConflictDoNothing({ target: [events.projectId, events.eventId] })
          .returning({ id: events.id })
          .pipe(atDatabase)
        if (rows.length === 0) return yield* new DuplicateEvent({ eventId: event.event.event_id })
        return undefined
      }),
      list: Effect.fn("EventStore.list")(function* (projectId, options) {
        const searchFilter = yield* eventSearchFilter(options)
        const db = yield* Db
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
            .select({ ...storedEventProjection, timestamp: sql<string>`${events.timestamp}::text` })
            .from(events)
            .innerJoin(eventNodes, nodeKey)
            .where(and(scope, eq(events.eventId, target.value)))
            .limit(1)
            .pipe(atDatabase)
          if (row === undefined) return yield* new NotFoundError()
          const key = sql`(${row.timestamp}::timestamptz, ${target.value}::text)`
          const position = sql`(${events.timestamp}, ${events.eventId})`
          const [selected, previous, next] = yield* Effect.all(
            [
              loadStoredEvent(row),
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
          .select(storedEventProjection)
          .from(events)
          .innerJoin(eventNodes, nodeKey)
          .where(eventKey(projectId, eventId))
          .limit(1)
          .pipe(atDatabase)
        if (row === undefined) return yield* new NotFoundError()
        return yield* loadStoredEvent(row)
      }),
      listByTrace: Effect.fn("EventStore.listByTrace")(
        function* (projectIds, traceId): Effect.fn.Return<readonly TraceError[], StoreError, Db> {
          if (projectIds.length === 0) return []
          const db = yield* Db
          const rows = yield* db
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
        const db = yield* Db
        const rows = yield* db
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
      insertBody,
      restoreBody: Effect.fn("EventStore.restoreBody")(function* (event, compressedRaw) {
        const db = yield* TxDb
        if (event.event.type === "transaction") {
          const trace = event.event.contexts?.trace
          const roots = yield* transactionRoot(db, event.project_id, event.event.event_id)
            .for("key share")
            .pipe(atDatabase)
          const root = roots.find(
            (row) =>
              row.traceId === trace?.trace_id?.toLowerCase() &&
              row.spanId === trace.span_id?.toLowerCase(),
          )
          if (root !== undefined) yield* putNode(db, event, root.receivedAt, compressedRaw)
          return
        }
        const [indexed] = yield* db
          .select({ receivedAt: events.receivedAt })
          .from(events)
          .where(
            and(
              eventKey(event.project_id, event.event.event_id),
              eq(events.type, event.event.type),
            ),
          )
          .for("key share")
          .pipe(atDatabase)
        if (indexed !== undefined) yield* putNode(db, event, indexed.receivedAt, compressedRaw)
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
          sql`${lt(eventNodes.receivedAt, before)} and ${unreferenced(db, eventNodes.projectId, eventNodes.eventId)}`,
          batchSize,
        )
        return { events: eventsCount, nodes: nodesCount }
      }),
    }),
  )
}
