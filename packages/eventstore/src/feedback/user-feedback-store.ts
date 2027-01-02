import type { EventId } from "@watchpost/events"
import { CorruptError, NotFoundError } from "@watchpost/failure"
import {
  Db,
  TxDb,
  atDatabase,
  containsPattern,
  decodeMsCursorPage,
  decodeRow,
  decodeRows,
  deleteInBatches,
  epochOf,
  msCursorBefore,
  msCursorEpoch,
  msOrderDesc,
  toDate,
  whenSome,
  type Queryable,
} from "@watchpost/postgres"
import type { Cursor, Page, IssueId, ProjectId } from "@watchpost/wire"
import { and, count, eq, gte, ilike, inArray, lt, or, sql, type SQL } from "drizzle-orm"
import { Context, Effect, Option, Layer } from "effect"

import { listAttachmentsByEvents } from "../attachments/by-event.ts"
import type { StoreError } from "../events/event-store.ts"
import { events } from "../events/schema.ts"
import {
  type FeedbackId,
  type FeedbackSource,
  type FeedbackStatus,
  type UserFeedback,
  UserFeedbackRecordSchema,
} from "./model.ts"
import { userFeedback } from "./schema.ts"

export type SaveFeedbackInput = {
  readonly projectId: ProjectId
  readonly eventId: EventId
  readonly associatedEventId: Option.Option<EventId>
  readonly source: FeedbackSource
  readonly name: Option.Option<string>
  readonly email: Option.Option<string>
  readonly message: string
  readonly url: Option.Option<string>
  readonly environment: Option.Option<string>
  readonly release: Option.Option<string>
  readonly timestamp: number
  readonly receivedAt: number
}

export type SaveFeedbackResult = {
  readonly kind: "created" | "updated" | "duplicate" | "conflict"
  readonly feedback: UserFeedback
}

export type ListFeedbackOptions = {
  readonly status: Option.Option<FeedbackStatus>
  readonly environments: readonly string[]
  readonly issueId: Option.Option<IssueId>
  readonly eventId: Option.Option<EventId>
  readonly query: Option.Option<string>
  readonly start: Option.Option<number>
  readonly end: Option.Option<number>
  readonly limit: number
  readonly cursor: Option.Option<Cursor>
}

const USER_REPORT_OVERWRITE_WINDOW_SECONDS = 300

const decodeFeedbackRecord = decodeRow(UserFeedbackRecordSchema)
const decodeFeedbackRecords = decodeRows(UserFeedbackRecordSchema)

const associatedEvent = and(
  eq(events.projectId, userFeedback.projectId),
  eq(events.eventId, userFeedback.associatedEventId),
)

const feedbackProjection = {
  id: userFeedback.id,
  project_id: userFeedback.projectId,
  event_id: userFeedback.eventId,
  associated_event_id: userFeedback.associatedEventId,
  issue_id: events.issueId,
  source: userFeedback.source,
  name: userFeedback.name,
  email: userFeedback.email,
  message: userFeedback.message,
  url: userFeedback.url,
  environment: sql<string | null>`coalesce(${userFeedback.environment}, ${events.environment})`,
  release: sql<string | null>`coalesce(${userFeedback.release}, ${events.release})`,
  status: userFeedback.status,
  timestamp: epochOf(userFeedback.timestamp),
  received_at: epochOf(userFeedback.receivedAt),
}

const loadFeedback = Effect.fnUntraced(function* (db: Queryable, projectId: ProjectId, where: SQL) {
  const [row] = yield* db
    .select(feedbackProjection)
    .from(userFeedback)
    .leftJoin(events, associatedEvent)
    .where(and(eq(userFeedback.projectId, projectId), where))
    .limit(1)
    .pipe(atDatabase)
  if (row === undefined) return yield* new NotFoundError()
  const record = yield* decodeFeedbackRecord(row)
  const attachmentsMap = yield* listAttachmentsByEvents(db, projectId, [record.event_id])
  return { ...record, attachments: attachmentsMap.get(record.event_id) ?? [] }
})

const hydrateFeedbackList = Effect.fnUntraced(function* (
  db: Queryable,
  projectId: string,
  rows: readonly unknown[],
) {
  if (rows.length === 0) return []
  const records = yield* decodeFeedbackRecords(rows)
  const eventIds = [...new Set(records.map((record) => record.event_id))]
  const attachmentsMap = yield* listAttachmentsByEvents(db, projectId, eventIds)
  const hydrated: UserFeedback[] = []
  for (const record of records) {
    hydrated.push({ ...record, attachments: attachmentsMap.get(record.event_id) ?? [] })
  }
  return hydrated
})

/** @effect-expect-leaking Db */
export class UserFeedbackStore extends Context.Service<
  UserFeedbackStore,
  {
    readonly save: (input: SaveFeedbackInput) => Effect.Effect<SaveFeedbackResult, StoreError, TxDb>
    readonly list: (
      projectId: ProjectId,
      options: ListFeedbackOptions,
    ) => Effect.Effect<Page<UserFeedback>, StoreError, Db>
    readonly countByIssue: (
      projectId: ProjectId,
      issueId: IssueId,
    ) => Effect.Effect<number, StoreError, Db>
    readonly setStatus: (
      projectId: ProjectId,
      feedbackId: FeedbackId,
      status: FeedbackStatus,
    ) => Effect.Effect<UserFeedback, StoreError, TxDb>
    readonly remove: (
      projectId: ProjectId,
      feedbackId: FeedbackId,
    ) => Effect.Effect<void, StoreError, Db>
    readonly prune: (before: Date, batchSize: number) => Effect.Effect<number, StoreError, Db>
  }
>()("watchpost/eventstore/UserFeedbackStore") {
  static readonly layer = Layer.succeed(
    UserFeedbackStore,
    UserFeedbackStore.of({
      save: Effect.fn("UserFeedbackStore.save")(function* (input) {
        const db = yield* TxDb
        const [written] = yield* db
          .insert(userFeedback)
          .values({
            projectId: input.projectId,
            eventId: input.eventId,
            associatedEventId: Option.getOrNull(input.associatedEventId),
            source: input.source,
            name: Option.getOrNull(input.name),
            email: Option.getOrNull(input.email),
            message: input.message,
            url: Option.getOrNull(input.url),
            environment: Option.getOrNull(input.environment),
            release: Option.getOrNull(input.release),
            timestamp: toDate(input.timestamp),
            receivedAt: toDate(input.receivedAt),
          })
          .onConflictDoUpdate({
            target: [userFeedback.projectId, userFeedback.eventId, userFeedback.source],
            set: {
              name: sql`excluded.name`,
              email: sql`excluded.email`,
              message: sql`excluded.message`,
              environment: sql`coalesce(${userFeedback.environment}, excluded.environment)`,
              release: sql`coalesce(${userFeedback.release}, excluded.release)`,
            },
            setWhere: sql`${userFeedback.source} = 'user_report' and excluded.received_at between ${userFeedback.receivedAt} and ${userFeedback.receivedAt} + make_interval(secs => ${USER_REPORT_OVERWRITE_WINDOW_SECONDS})`,
          })
          .returning({ created: sql<boolean>`old.id is null` })
          .pipe(atDatabase)
        const feedback = yield* loadFeedback(
          db,
          input.projectId,
          sql`${userFeedback.eventId} = ${input.eventId} and ${userFeedback.source} = ${input.source}`,
        )
        if (written === undefined)
          return {
            kind: input.source === "user_report" ? "conflict" : "duplicate",
            feedback,
          } satisfies SaveFeedbackResult
        return {
          kind: written.created ? "created" : "updated",
          feedback,
        } satisfies SaveFeedbackResult
      }),

      list: Effect.fn("UserFeedbackStore.list")(function* (projectId, options) {
        const db = yield* Db
        const searchPattern = Option.map(
          Option.filter(
            Option.map(options.query, (value) => value.trim()),
            (value) => value.length > 0,
          ),
          containsPattern,
        )
        const rows = yield* db
          .select({
            ...feedbackProjection,
            cursorAt: msCursorEpoch(userFeedback.receivedAt),
          })
          .from(userFeedback)
          .leftJoin(events, associatedEvent)
          .where(
            and(
              eq(userFeedback.projectId, projectId),
              whenSome(options.status, (status) => eq(userFeedback.status, status)),
              options.environments.length > 0
                ? inArray(feedbackProjection.environment, [...options.environments])
                : undefined,
              whenSome(options.issueId, (issueId) => eq(events.issueId, issueId)),
              whenSome(options.eventId, (eventId) =>
                or(eq(userFeedback.eventId, eventId), eq(userFeedback.associatedEventId, eventId)),
              ),
              whenSome(searchPattern, (pattern) =>
                or(
                  ilike(userFeedback.message, pattern),
                  ilike(userFeedback.name, pattern),
                  ilike(userFeedback.email, pattern),
                  ilike(userFeedback.url, pattern),
                ),
              ),
              whenSome(options.start, (start) => gte(userFeedback.receivedAt, toDate(start))),
              whenSome(options.end, (end) => lt(userFeedback.receivedAt, toDate(end))),
              whenSome(options.cursor, (cursor) =>
                msCursorBefore(
                  userFeedback.receivedAt,
                  userFeedback.id,
                  cursor.timestamp,
                  cursor.id,
                ),
              ),
            ),
          )
          .orderBy(...msOrderDesc(userFeedback.receivedAt, userFeedback.id))
          .limit(options.limit + 1)
          .pipe(atDatabase)

        return yield* decodeMsCursorPage(rows, options.limit, (items) =>
          hydrateFeedbackList(db, projectId, items),
        )
      }),

      countByIssue: Effect.fn("UserFeedbackStore.countByIssue")(function* (projectId, issueId) {
        const db = yield* Db
        const [row] = yield* db
          .select({ count: count() })
          .from(userFeedback)
          .innerJoin(events, associatedEvent)
          .where(and(eq(userFeedback.projectId, projectId), eq(events.issueId, issueId)))
          .pipe(atDatabase)
        if (row === undefined) return yield* new CorruptError({ reason: "反馈计数缺少结果" })
        return row.count
      }),

      setStatus: Effect.fn("UserFeedbackStore.setStatus")(
        function* (projectId, feedbackId, status) {
          const db = yield* TxDb
          const target = eq(userFeedback.id, feedbackId)
          const [row] = yield* db
            .update(userFeedback)
            .set({ status })
            .where(and(eq(userFeedback.projectId, projectId), target))
            .returning({ id: userFeedback.id })
            .pipe(atDatabase)
          if (row === undefined) return yield* new NotFoundError()
          return yield* loadFeedback(db, projectId, target)
        },
      ),

      remove: Effect.fn("UserFeedbackStore.remove")(function* (projectId, feedbackId) {
        const db = yield* Db
        const deleted = yield* db
          .delete(userFeedback)
          .where(and(eq(userFeedback.projectId, projectId), eq(userFeedback.id, feedbackId)))
          .returning({ id: userFeedback.id })
          .pipe(atDatabase)
        if (deleted.length === 0) return yield* new NotFoundError()
        return undefined
      }),

      prune: Effect.fn("UserFeedbackStore.prune")(function* (before, batchSize) {
        const db = yield* Db
        return yield* deleteInBatches(
          db,
          userFeedback,
          lt(userFeedback.receivedAt, before),
          batchSize,
        )
      }),
    }),
  )
}
