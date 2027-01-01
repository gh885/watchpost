import type { CorruptError, UnavailableError } from "@watchpost/failure"
import {
  Db,
  TxDb,
  atDatabase,
  decodeCursorPage,
  decodeRows,
  deleteInBatches,
  epochOf,
  msCursorBeforeInt,
  msCursorEpoch,
  msOrderDesc,
  toDate,
  whenSome,
} from "@watchpost/postgres"
import type { IssueActivityCursor, IssueId, Page, ProjectId } from "@watchpost/wire"
import { and, asc, count, eq, gte, lt, ne, sql } from "drizzle-orm"
import type { SelectResultFields } from "drizzle-orm/query-builders/select.types"
import { Context, Effect, Layer, Option, Predicate, Schema } from "effect"

import {
  type ActionPosition,
  COMMIT_WINDOW_SECONDS,
  OCCURRENCE_ACTION_TYPES,
  type RecordedAction,
  RecordedActionSchema,
} from "./model.ts"
import { actionLogCursors, issueActionLog } from "./schema.ts"

const decodeRecordedActions = decodeRows(RecordedActionSchema)

const actionProjection = {
  id: issueActionLog.id,
  projectId: issueActionLog.projectId,
  type: issueActionLog.type,
  source: issueActionLog.source,
  actorId: issueActionLog.actorId,
  data: issueActionLog.data,
  occurredAt: epochOf(issueActionLog.occurredAt),
}

type ActionRow = SelectResultFields<typeof actionProjection>

const OCCURRENCE_TYPES = new Set<string>(OCCURRENCE_ACTION_TYPES)

const decodeActionData = (type: string, data: unknown) => {
  if (!Predicate.isObject(data)) return null
  if (OCCURRENCE_TYPES.has(type) && !("environment" in data)) {
    return { ...data, environment: null, type }
  }
  return { ...data, type }
}

const decodeActionRows = (rows: readonly ActionRow[]) =>
  decodeRecordedActions(
    rows.map((row) => ({
      position: { occurredAt: row.occurredAt, id: row.id },
      projectId: row.projectId,
      actorId: row.actorId,
      source: row.source,
      action: decodeActionData(row.type, row.data),
    })),
  )

const read = Effect.fn("ActionLog.read")(function* (options: ReadOptions) {
  const db = yield* Db
  const rows = yield* db
    .select(actionProjection)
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
  return yield* decodeActionRows(rows)
})

const listForIssue = Effect.fn("ActionLog.listForIssue")(function* (
  projectId: ProjectId,
  issueId: string,
  limit: number,
  cursor: Option.Option<IssueActivityCursor>,
): Effect.fn.Return<Page<RecordedAction, IssueActivityCursor>, ActionError, Db> {
  const db = yield* Db
  const rows = yield* db
    .select({
      ...actionProjection,
      cursorAt: msCursorEpoch(issueActionLog.occurredAt),
    })
    .from(issueActionLog)
    .where(
      and(
        eq(issueActionLog.projectId, projectId),
        eq(issueActionLog.issueId, issueId),
        ne(issueActionLog.type, "event_counted"),
        whenSome(cursor, (position) =>
          msCursorBeforeInt(
            issueActionLog.occurredAt,
            issueActionLog.id,
            position.timestamp,
            position.actionId,
          ),
        ),
      ),
    )
    .orderBy(...msOrderDesc(issueActionLog.occurredAt, issueActionLog.id))
    .limit(limit + 1)
    .pipe(atDatabase)
  return yield* decodeCursorPage(rows, limit, decodeActionRows, (row) => ({
    timestamp: row.cursorAt,
    actionId: row.id,
  }))
})

const countOccurrences = Effect.fn("ActionLog.countOccurrences")(function* (
  issueId: string,
  since: number,
  environment: Option.Option<string>,
) {
  const db = yield* Db
  const [row] = yield* db
    .select({ value: count() })
    .from(issueActionLog)
    .where(
      and(
        eq(issueActionLog.issueId, issueId),
        eq(issueActionLog.type, "event_counted"),
        gte(issueActionLog.occurredAt, toDate(since)),
        whenSome(environment, (env) => sql`${issueActionLog.data} ->> 'environment' = ${env}`),
      ),
    )
    .pipe(atDatabase)
  return row?.value ?? 0
})

const countOccurrencesBatch = Effect.fn("ActionLog.countOccurrencesBatch")(function* (
  queries: readonly OccurrenceCountQuery[],
) {
  if (queries.length === 0) return []
  const values = sql.join(
    queries.map(
      (query, index) =>
        sql`(${index}::int, ${query.issueId}::uuid, ${toDate(query.since)}::timestamptz, ${Option.getOrNull(query.environment)}::text)`,
    ),
    sql`, `,
  )
  const db = yield* Db
  const result = yield* db
    .execute(
      sql`select q.idx::int as idx, count(l.id)::int as value
          from (values ${values}) as q(idx, issue_id, since, env)
          left join ${issueActionLog} l
            on l.issue_id = q.issue_id
            and l.type = 'event_counted'
            and l.occurred_at >= q.since
            and (q.env is null or l.data ->> 'environment' = q.env)
          group by q.idx`,
    )
    .pipe(atDatabase)
  const rows = yield* decodeRows(Schema.Struct({ idx: Schema.Int, value: Schema.Int }))(result.rows)
  const counts = Array.from({ length: queries.length }, () => 0)
  for (const row of rows) {
    if (row.idx >= 0 && row.idx < counts.length) counts[row.idx] = row.value
  }
  return counts
})

const lockConsumer = Effect.fn("ActionLog.lockConsumer")(function* (name: string) {
  const db = yield* TxDb
  const result = yield* db
    .execute(
      sql`select pg_try_advisory_xact_lock(hashtextextended(${`action-log:${name}`}, 0)) as locked`,
    )
    .pipe(atDatabase)
  const rows = yield* decodeRows(Schema.Struct({ locked: Schema.Boolean }))(result.rows)
  return rows.some((row) => row.locked)
})

const cursor = Effect.fn("ActionLog.cursor")(function* (name: string) {
  const db = yield* Db
  const [row] = yield* db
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
  const db = yield* Db
  yield* db
    .insert(actionLogCursors)
    .values({ name, ...values })
    .onConflictDoUpdate({
      target: actionLogCursors.name,
      set: { ...values, updatedAt: sql`now()` },
      setWhere: sql`${actionLogCursors.actionId} < ${position.id}`,
    })
    .pipe(atDatabase)
})

const reset = Effect.fn("ActionLog.reset")(function* (name: string) {
  const db = yield* Db
  const result = yield* db
    .delete(actionLogCursors)
    .where(eq(actionLogCursors.name, name))
    .pipe(atDatabase)
  return (result.rowCount ?? 0) > 0
})

const pruneOccurrences = Effect.fn("ActionLog.pruneOccurrences")(function* (
  before: Date,
  batchSize?: number,
) {
  const db = yield* Db
  return yield* deleteInBatches(
    db,
    issueActionLog,
    sql`${eq(issueActionLog.type, "event_counted")} and ${lt(issueActionLog.occurredAt, before)}`,
    batchSize ?? 1000,
  )
})

export type RecordActionInput = Omit<RecordedAction, "position"> & {
  readonly idempotencyKey: Option.Option<string>
}

export type ReadOptions = {
  readonly cursor: Option.Option<ActionPosition>
  readonly limit: number
}

export type OccurrenceCountQuery = {
  readonly issueId: IssueId
  readonly since: number
  readonly environment: Option.Option<string>
}

export type ActionError = CorruptError | UnavailableError

/** @effect-expect-leaking Db */
export class ActionLog extends Context.Service<
  ActionLog,
  {
    readonly read: (
      options: ReadOptions,
    ) => Effect.Effect<readonly RecordedAction[], ActionError, Db>
    readonly listForIssue: (
      projectId: ProjectId,
      issueId: IssueId,
      limit: number,
      cursor: Option.Option<IssueActivityCursor>,
    ) => Effect.Effect<Page<RecordedAction, IssueActivityCursor>, ActionError, Db>
    readonly lockConsumer: (name: string) => Effect.Effect<boolean, ActionError, TxDb>
    readonly cursor: (name: string) => Effect.Effect<Option.Option<ActionPosition>, ActionError, Db>
    readonly countOccurrences: (
      issueId: IssueId,
      since: number,
      environment: Option.Option<string>,
    ) => Effect.Effect<number, ActionError, Db>
    readonly countOccurrencesBatch: (
      queries: readonly OccurrenceCountQuery[],
    ) => Effect.Effect<readonly number[], ActionError, Db>
    readonly advance: (
      name: string,
      position: ActionPosition,
    ) => Effect.Effect<void, ActionError, Db>
    readonly reset: (name: string) => Effect.Effect<boolean, ActionError, Db>
    readonly pruneOccurrences: (
      before: Date,
      batchSize?: number,
    ) => Effect.Effect<number, ActionError, Db>
  }
>()("watchpost/issues/ActionLog") {
  static readonly layer = Layer.succeed(
    ActionLog,
    ActionLog.of({
      read,
      listForIssue,
      lockConsumer,
      cursor,
      countOccurrences,
      countOccurrencesBatch,
      advance,
      reset,
      pruneOccurrences,
    }),
  )
}
