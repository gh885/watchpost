import type { EventId } from "@watchpost/events/interfaces"
import { NotFoundError } from "@watchpost/failure"
import type { IssueId } from "@watchpost/issues"
import {
  Db,
  atDatabase,
  containsPattern,
  decodeMsCursorPage,
  decodeRow,
  decodeRows,
  deleteInBatches,
  epochOf,
  lockEventLink,
  msCursorBefore,
  msCursorEpoch,
  msOrderDesc,
  toDate,
  whenSome,
  type Queryable,
} from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import type { Cursor, Page } from "@watchpost/wire"
import { and, eq, gte, ilike, isNull, lt, or, sql } from "drizzle-orm"
import type { SelectResultFields } from "drizzle-orm/query-builders/select.types"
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
  readonly environment: Option.Option<string>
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

const feedbackProjection = {
  id: userFeedback.id,
  project_id: userFeedback.projectId,
  event_id: userFeedback.eventId,
  associated_event_id: userFeedback.associatedEventId,
  issue_id: userFeedback.issueId,
  source: userFeedback.source,
  name: userFeedback.name,
  email: userFeedback.email,
  message: userFeedback.message,
  url: userFeedback.url,
  environment: userFeedback.environment,
  release: userFeedback.release,
  status: userFeedback.status,
  timestamp: epochOf(userFeedback.timestamp),
  received_at: epochOf(userFeedback.receivedAt),
}

type RawFeedbackRow = SelectResultFields<typeof feedbackProjection>

const hydrateFeedback = Effect.fnUntraced(function* (
  db: Queryable,
  projectId: string,
  row: RawFeedbackRow,
) {
  const attachmentsMap = yield* listAttachmentsByEvents(db, projectId, [row.event_id])
  const record = yield* decodeFeedbackRecord(row)
  return { ...record, attachments: attachmentsMap.get(row.event_id) ?? [] }
})

const hydrateFeedbackList = Effect.fnUntraced(function* (
  db: Queryable,
  projectId: string,
  rows: readonly RawFeedbackRow[],
) {
  if (rows.length === 0) return []
  const eventIds = [...new Set(rows.map((row) => row.event_id))]
  const attachmentsMap = yield* listAttachmentsByEvents(db, projectId, eventIds)
  const records = yield* decodeFeedbackRecords(rows)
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
    readonly save: (input: SaveFeedbackInput) => Effect.Effect<SaveFeedbackResult, StoreError, Db>
    readonly attachIssue: (
      projectId: ProjectId,
      eventId: EventId,
      issueId: IssueId,
      environment: Option.Option<string>,
    ) => Effect.Effect<number, StoreError, Db>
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
    ) => Effect.Effect<UserFeedback, StoreError, Db>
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
        const db = yield* Db
        let issueId: string | null = null
        let environment = Option.getOrNull(input.environment)
        let release = Option.getOrNull(input.release)

        if (Option.isSome(input.associatedEventId)) {
          yield* lockEventLink(db, input.projectId, input.associatedEventId.value)
          const [event] = yield* db
            .select({
              issueId: events.issueId,
              environment: events.environment,
              release: events.release,
            })
            .from(events)
            .where(
              and(
                eq(events.projectId, input.projectId),
                eq(events.eventId, input.associatedEventId.value),
              ),
            )
            .limit(1)
            .pipe(atDatabase)
          if (event !== undefined) {
            issueId = event.issueId
            environment = environment ?? event.environment
            release = release ?? event.release
          }
        }

        const [inserted] = yield* db
          .insert(userFeedback)
          .values({
            projectId: input.projectId,
            eventId: input.eventId,
            associatedEventId: Option.getOrNull(input.associatedEventId),
            issueId,
            source: input.source,
            name: Option.getOrNull(input.name),
            email: Option.getOrNull(input.email),
            message: input.message,
            url: Option.getOrNull(input.url),
            environment,
            release,
            timestamp: toDate(input.timestamp),
            receivedAt: toDate(input.receivedAt),
          })
          .onConflictDoNothing({
            target: [userFeedback.projectId, userFeedback.eventId, userFeedback.source],
          })
          .returning(feedbackProjection)
          .pipe(atDatabase)

        if (inserted !== undefined) {
          return {
            kind: "created",
            feedback: yield* hydrateFeedback(db, input.projectId, inserted),
          } satisfies SaveFeedbackResult
        }

        const [existing] = yield* db
          .select(feedbackProjection)
          .from(userFeedback)
          .where(
            and(
              eq(userFeedback.projectId, input.projectId),
              eq(userFeedback.eventId, input.eventId),
              eq(userFeedback.source, input.source),
            ),
          )
          .limit(1)
          .pipe(atDatabase)
        if (existing === undefined) return yield* new NotFoundError()

        if (input.source === "user_report") {
          if (input.receivedAt - existing.received_at > USER_REPORT_OVERWRITE_WINDOW_SECONDS) {
            return {
              kind: "conflict",
              feedback: yield* hydrateFeedback(db, input.projectId, existing),
            } satisfies SaveFeedbackResult
          }
          const [updated] = yield* db
            .update(userFeedback)
            .set({
              name: Option.getOrNull(input.name),
              email: Option.getOrNull(input.email),
              message: input.message,
              issueId: existing.issue_id ?? issueId,
              environment: existing.environment ?? environment,
              release: existing.release ?? release,
            })
            .where(eq(userFeedback.id, existing.id))
            .returning(feedbackProjection)
            .pipe(atDatabase)
          return {
            kind: "updated",
            feedback: yield* hydrateFeedback(db, input.projectId, updated ?? existing),
          } satisfies SaveFeedbackResult
        }

        return {
          kind: "duplicate",
          feedback: yield* hydrateFeedback(db, input.projectId, existing),
        } satisfies SaveFeedbackResult
      }),

      attachIssue: Effect.fn("UserFeedbackStore.attachIssue")(
        function* (projectId, eventId, issueId, environment) {
          const db = yield* Db
          const updated = yield* db
            .update(userFeedback)
            .set({
              issueId,
              environment: Option.isSome(environment)
                ? sql`coalesce(${userFeedback.environment}, ${environment.value})`
                : userFeedback.environment,
            })
            .where(
              and(
                eq(userFeedback.projectId, projectId),
                eq(userFeedback.associatedEventId, eventId),
                isNull(userFeedback.issueId),
              ),
            )
            .returning({ id: userFeedback.id })
            .pipe(atDatabase)
          return updated.length
        },
      ),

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
          .where(
            and(
              eq(userFeedback.projectId, projectId),
              whenSome(options.status, (status) => eq(userFeedback.status, status)),
              whenSome(options.environment, (environment) =>
                eq(userFeedback.environment, environment),
              ),
              whenSome(options.issueId, (issueId) => eq(userFeedback.issueId, issueId)),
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
        const [row] = yield* (yield* Db)
          .select({ count: sql<number>`count(*)::int` })
          .from(userFeedback)
          .where(and(eq(userFeedback.projectId, projectId), eq(userFeedback.issueId, issueId)))
          .pipe(atDatabase)
        return row?.count ?? 0
      }),

      setStatus: Effect.fn("UserFeedbackStore.setStatus")(
        function* (projectId, feedbackId, status) {
          const db = yield* Db
          const [row] = yield* db
            .update(userFeedback)
            .set({ status })
            .where(and(eq(userFeedback.projectId, projectId), eq(userFeedback.id, feedbackId)))
            .returning(feedbackProjection)
            .pipe(atDatabase)
          if (row === undefined) return yield* new NotFoundError()
          return yield* hydrateFeedback(db, projectId, row)
        },
      ),

      remove: Effect.fn("UserFeedbackStore.remove")(function* (projectId, feedbackId) {
        const deleted = yield* (yield* Db)
          .delete(userFeedback)
          .where(and(eq(userFeedback.projectId, projectId), eq(userFeedback.id, feedbackId)))
          .returning({ id: userFeedback.id })
          .pipe(atDatabase)
        if (deleted.length === 0) return yield* new NotFoundError()
        return undefined
      }),

      prune: Effect.fn("UserFeedbackStore.prune")(function* (before, batchSize) {
        return yield* deleteInBatches(
          yield* Db,
          userFeedback,
          lt(userFeedback.receivedAt, before),
          batchSize,
        )
      }),
    }),
  )
}
