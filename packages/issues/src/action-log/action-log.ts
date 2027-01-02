import { CorruptError, type UnavailableError } from "@watchpost/failure"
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
import { and, asc, eq, getTableName, gt, inArray, lt, lte, ne, sql } from "drizzle-orm"
import type { SelectResultFields } from "drizzle-orm/query-builders/select.types"
import { Context, Effect, Layer, Option, Predicate, Schema } from "effect"

import type { GroupHashId } from "../issue/model.ts"
import {
  ACTION_CONSUMER_VALUES,
  type ActionConsumer,
  type ActionPosition,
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

const settleSequenceGaps = Effect.fnUntraced(function* () {
  const db = yield* TxDb
  yield* db.execute(sql`savepoint action_log_barrier`).pipe(atDatabase)
  const barrier = yield* db
    .execute(
      sql`select set_config('lock_timeout', '100ms', true)
          from pg_sequence
          where seqrelid = pg_get_serial_sequence(${getTableName(issueActionLog)}, ${issueActionLog.id.name})::regclass
            and seqcache = 1 and seqincrement = 1 and not seqcycle
            and current_setting('transaction_isolation') = 'read committed'`,
    )
    .pipe(atDatabase)
  if (barrier.rows.length !== 1) {
    return yield* new CorruptError({
      reason: "活动流需要 READ COMMITTED 和步长、缓存均为 1 的非循环序列",
    })
  }
  yield* db.execute(sql`lock table ${issueActionLog} in share mode`).pipe(atDatabase)
  yield* db.execute(sql`rollback to savepoint action_log_barrier`).pipe(atDatabase)
  return yield* db
    .execute(sql`release savepoint action_log_barrier`)
    .pipe(atDatabase, Effect.asVoid)
})

const read = Effect.fn("ActionLog.read")(function* ({ cursor, limit }: ReadOptions) {
  const db = yield* TxDb
  const after = Option.match(cursor, { onNone: () => 0, onSome: (position) => position.id })
  const selectBatch = (through: Option.Option<number>) =>
    db
      .select(actionProjection)
      .from(issueActionLog)
      .where(
        and(
          gt(issueActionLog.id, after),
          whenSome(through, (id) => lte(issueActionLog.id, id)),
        ),
      )
      .orderBy(asc(issueActionLog.id))
      .limit(limit)
      .pipe(atDatabase)
  const rows = yield* selectBatch(Option.none())
  const last = rows.at(-1)
  if (last === undefined || last.id === after + rows.length) return yield* decodeActionRows(rows)
  yield* settleSequenceGaps()
  const settled = yield* selectBatch(Option.some(last.id))
  return yield* decodeActionRows(settled)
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

const countOccurrencesBatch = Effect.fn("ActionLog.countOccurrencesBatch")(function* (
  queries: readonly OccurrenceCountQuery[],
) {
  if (queries.length === 0) return []
  const values = sql.join(
    queries.map(
      (query, index) =>
        sql`(${index}::int, ${query.throughId}::bigint, to_timestamp(${query.since}), ${Option.getOrNull(query.environment)}::text)`,
    ),
    sql`, `,
  )
  const db = yield* Db
  const result = yield* db
    .execute(
      sql`select q.idx::int as idx, count(l.id)::int as value
          from (values ${values}) as q(idx, through_id, since, env)
          join ${issueActionLog} anchor on anchor.id = q.through_id
          left join ${issueActionLog} l
            on l.issue_id = anchor.issue_id
            and l.type = 'event_counted'
            and l.occurred_at >= q.since
            and (l.occurred_at, l.id) <= (anchor.occurred_at, anchor.id)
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

const consumerLockKey = (name: ActionConsumer) => sql`hashtextextended(${`action-log:${name}`}, 0)`

const lockConsumer = Effect.fn("ActionLog.lockConsumer")(function* (name: ActionConsumer) {
  const db = yield* TxDb
  const result = yield* db
    .execute(sql`select pg_try_advisory_xact_lock(${consumerLockKey(name)}) as locked`)
    .pipe(atDatabase)
  const rows = yield* decodeRows(Schema.Struct({ locked: Schema.Boolean }))(result.rows)
  return rows.some((row) => row.locked)
})

const cursor = Effect.fn("ActionLog.cursor")(function* (name: ActionConsumer) {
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

const advance = Effect.fn("ActionLog.advance")(function* (
  name: ActionConsumer,
  position: ActionPosition,
) {
  const values = { occurredAt: toDate(position.occurredAt), actionId: position.id }
  const db = yield* TxDb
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

const reset = Effect.fn("ActionLog.reset")(function* (name: ActionConsumer) {
  const db = yield* TxDb
  yield* db.execute(sql`select pg_advisory_xact_lock(${consumerLockKey(name)})`).pipe(atDatabase)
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
  const consumedThrough = db
    .select({ id: sql`min(${actionLogCursors.actionId})` })
    .from(actionLogCursors)
    .where(inArray(actionLogCursors.name, ACTION_CONSUMER_VALUES))
    .having(sql`count(*) = ${ACTION_CONSUMER_VALUES.length}`)
  return yield* deleteInBatches(
    db,
    issueActionLog,
    sql`${eq(issueActionLog.type, "event_counted")} and ${lt(issueActionLog.occurredAt, before)} and ${lte(issueActionLog.id, consumedThrough)}`,
    batchSize ?? 1000,
  )
})

export type RecordActionInput = Omit<RecordedAction, "position" | "source"> & {
  readonly idempotencyKey: Option.Option<string>
} & (
    | { readonly source: "ingest"; readonly hashId: GroupHashId }
    | { readonly source: Exclude<RecordedAction["source"], "ingest"> }
  )

export type ReadOptions = {
  readonly cursor: Option.Option<ActionPosition>
  readonly limit: number
}

export type OccurrenceCountQuery = {
  readonly throughId: ActionPosition["id"]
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
    ) => Effect.Effect<readonly RecordedAction[], ActionError, TxDb>
    readonly listForIssue: (
      projectId: ProjectId,
      issueId: IssueId,
      limit: number,
      cursor: Option.Option<IssueActivityCursor>,
    ) => Effect.Effect<Page<RecordedAction, IssueActivityCursor>, ActionError, Db>
    readonly lockConsumer: (name: ActionConsumer) => Effect.Effect<boolean, ActionError, TxDb>
    readonly cursor: (
      name: ActionConsumer,
    ) => Effect.Effect<Option.Option<ActionPosition>, ActionError, Db>
    readonly countOccurrencesBatch: (
      queries: readonly OccurrenceCountQuery[],
    ) => Effect.Effect<readonly number[], ActionError, Db>
    readonly advance: (
      name: ActionConsumer,
      position: ActionPosition,
    ) => Effect.Effect<void, ActionError, TxDb>
    readonly reset: (name: ActionConsumer) => Effect.Effect<boolean, ActionError, TxDb>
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
      countOccurrencesBatch,
      advance,
      reset,
      pruneOccurrences,
    }),
  )
}
