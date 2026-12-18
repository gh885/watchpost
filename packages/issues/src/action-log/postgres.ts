import {
  Db,
  type Queryable,
  atDatabase,
  atDecode,
  decodeRows,
  epochOf,
  toDate,
  whenSome,
} from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import type { IssueActivityCursor, Page } from "@watchpost/wire"
import { and, asc, count, desc, eq, gte, lt, ne, sql } from "drizzle-orm"
import { Effect, Layer, Option, Predicate, Schema } from "effect"

import {
  type ActionPosition,
  COMMIT_WINDOW_SECONDS,
  IssueActionSchema,
  type RecordedAction,
  RecordedActionSchema,
} from "./model.ts"
import { ActionLog, type ActionError, type ReadOptions, type RecordActionInput } from "./service.ts"
import { actionLogCursors, issueActionLog } from "./tables.ts"

const encodeAction = Schema.encodeEffect(IssueActionSchema)
const decodeRecordedActions = decodeRows(RecordedActionSchema)

export const recordAction = Effect.fn("issues.recordAction")(function* (
  db: Queryable,
  input: RecordActionInput,
) {
  const { type, ...data } = yield* encodeAction(input.action).pipe(atDecode)
  yield* db
    .insert(issueActionLog)
    .values({
      projectId: input.projectId,
      issueId: input.action.issueId,
      type,
      source: input.source,
      actorId: Option.getOrNull(input.actorId),
      idempotencyKey: Option.getOrNull(input.idempotencyKey),
      data,
    })
    .onConflictDoNothing()
    .pipe(atDatabase)
})

const read = Effect.fn("ActionLog.read")(function* (options: ReadOptions) {
  const rows = yield* (yield* Db)
    .select({
      id: issueActionLog.id,
      projectId: issueActionLog.projectId,
      type: issueActionLog.type,
      source: issueActionLog.source,
      actorId: issueActionLog.actorId,
      data: issueActionLog.data,
      occurredAt: epochOf(issueActionLog.occurredAt),
    })
    .from(issueActionLog)
    .where(
      and(
        sql`${issueActionLog.occurredAt} < now() - ${COMMIT_WINDOW_SECONDS} * interval '1 second'`,
        whenSome(options.cursor, (p) => sql`${issueActionLog.id} > ${p.id}`),
      ),
    )
    .orderBy(asc(issueActionLog.id))
    .limit(options.limit)
    .pipe(atDatabase)
  return yield* decodeRecordedActions(
    rows.map((row) => ({
      position: { occurredAt: row.occurredAt, id: row.id },
      projectId: row.projectId,
      actorId: row.actorId,
      source: row.source,
      action: Predicate.isObject(row.data) ? { ...row.data, type: row.type } : null,
    })),
  )
})

const listForIssue = Effect.fn("ActionLog.listForIssue")(function* (
  projectId: ProjectId,
  issueId: string,
  limit: number,
  cursor: Option.Option<IssueActivityCursor>,
): Effect.fn.Return<Page<RecordedAction, IssueActivityCursor>, ActionError, Db> {
  const rows = yield* (yield* Db)
    .select({
      id: issueActionLog.id,
      projectId: issueActionLog.projectId,
      type: issueActionLog.type,
      source: issueActionLog.source,
      actorId: issueActionLog.actorId,
      data: issueActionLog.data,
      occurredAt: epochOf(issueActionLog.occurredAt),
      cursorAt:
        sql<number>`(extract(epoch from date_trunc('milliseconds', ${issueActionLog.occurredAt})) * 1000)::bigint`.mapWith(
          Number,
        ),
    })
    .from(issueActionLog)
    .where(
      and(
        eq(issueActionLog.projectId, projectId),
        eq(issueActionLog.issueId, issueId),
        ne(issueActionLog.type, "event_counted"),
        whenSome(cursor, (position) => {
          const boundary = toDate(position.timestamp / 1000)
          const sameMillisecondEnd = new Date(position.timestamp + 1)
          return sql`(${issueActionLog.occurredAt} < ${boundary} or (${issueActionLog.occurredAt} < ${sameMillisecondEnd} and ${issueActionLog.id} < ${position.actionId}))`
        }),
      ),
    )
    .orderBy(
      desc(sql`date_trunc('milliseconds', ${issueActionLog.occurredAt})`),
      desc(issueActionLog.id),
    )
    .limit(limit + 1)
    .pipe(atDatabase)
  const pageRows = rows.slice(0, limit)
  const last = pageRows.at(-1)
  const items = yield* decodeRecordedActions(
    pageRows.map((row) => ({
      position: { occurredAt: row.occurredAt, id: row.id },
      projectId: row.projectId,
      actorId: row.actorId,
      source: row.source,
      action: Predicate.isObject(row.data) ? { ...row.data, type: row.type } : null,
    })),
  )
  const nextCursor =
    rows.length > limit && last !== undefined
      ? Option.some({ timestamp: last.cursorAt, actionId: last.id })
      : Option.none()
  return { items, nextCursor }
})

const countOccurrences = Effect.fn("ActionLog.countOccurrences")(function* (
  issueId: string,
  since: number,
) {
  const [row] = yield* (yield* Db)
    .select({ value: count() })
    .from(issueActionLog)
    .where(
      and(
        eq(issueActionLog.issueId, issueId),
        eq(issueActionLog.type, "event_counted"),
        gte(issueActionLog.occurredAt, toDate(since)),
      ),
    )
    .pipe(atDatabase)
  return row?.value ?? 0
})

const cursor = Effect.fn("ActionLog.cursor")(function* (name: string) {
  const [row] = yield* (yield* Db)
    .select({
      occurredAt: epochOf(actionLogCursors.occurredAt),
      id: actionLogCursors.actionId,
    })
    .from(actionLogCursors)
    .where(eq(actionLogCursors.name, name))
    .limit(1)
    .pipe(atDatabase)
  return Option.fromUndefinedOr(row)
})

const advance = Effect.fn("ActionLog.advance")(function* (name: string, position: ActionPosition) {
  const values = { occurredAt: toDate(position.occurredAt), actionId: position.id }
  yield* (yield* Db)
    .insert(actionLogCursors)
    .values({ name, ...values })
    .onConflictDoUpdate({
      target: actionLogCursors.name,
      set: { ...values, updatedAt: sql`now()` },
    })
    .pipe(atDatabase)
})

const pruneOccurrences = Effect.fn("ActionLog.pruneOccurrences")(function* (before: Date) {
  const result = yield* (yield* Db)
    .delete(issueActionLog)
    .where(and(eq(issueActionLog.type, "event_counted"), lt(issueActionLog.occurredAt, before)))
    .pipe(atDatabase)
  return result.rowCount ?? 0
})

export const actionLogLayer = Layer.succeed(
  ActionLog,
  ActionLog.of({ read, listForIssue, cursor, countOccurrences, advance, pruneOccurrences }),
)
