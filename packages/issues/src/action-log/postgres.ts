import {
  Db,
  TxDb,
  type Queryable,
  atDatabase,
  atDecode,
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
import type { ProjectId } from "@watchpost/projects"
import type { IssueActivityCursor, Page } from "@watchpost/wire"
import { and, asc, count, eq, gte, lt, ne, sql } from "drizzle-orm"
import type { SelectResultFields } from "drizzle-orm/query-builders/select.types"
import { Effect, Layer, Option, Predicate, Schema } from "effect"

import {
  type ActionPosition,
  COMMIT_WINDOW_SECONDS,
  IssueActionSchema,
  OCCURRENCE_ACTION_TYPES,
  type RecordedAction,
  RecordedActionSchema,
} from "./model.ts"
import {
  ActionLog,
  type ActionError,
  type OccurrenceCountQuery,
  type ReadOptions,
  type RecordActionInput,
} from "./service.ts"
import { actionLogCursors, issueActionLog } from "./tables.ts"

const encodeAction = Schema.encodeEffect(IssueActionSchema)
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
  const rows = yield* (yield* Db)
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
  const [row] = yield* (yield* Db)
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
  const result = yield* (yield* Db)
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
  const result = yield* (yield* TxDb)
    .execute(
      sql`select pg_try_advisory_xact_lock(hashtextextended(${`action-log:${name}`}, 0)) as locked`,
    )
    .pipe(atDatabase)
  const rows = yield* decodeRows(Schema.Struct({ locked: Schema.Boolean }))(result.rows)
  return rows.some((row) => row.locked)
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
      setWhere: sql`${actionLogCursors.actionId} < ${position.id}`,
    })
    .pipe(atDatabase)
})

const reset = Effect.fn("ActionLog.reset")(function* (name: string) {
  const result = yield* (yield* Db)
    .delete(actionLogCursors)
    .where(eq(actionLogCursors.name, name))
    .pipe(atDatabase)
  return (result.rowCount ?? 0) > 0
})

const pruneOccurrences = Effect.fn("ActionLog.pruneOccurrences")(function* (
  before: Date,
  batchSize?: number,
) {
  return yield* deleteInBatches(
    yield* Db,
    issueActionLog,
    sql`${eq(issueActionLog.type, "event_counted")} and ${lt(issueActionLog.occurredAt, before)}`,
    batchSize ?? 1000,
  )
})

export const actionLogLayer = Layer.succeed(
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
