import { Db, atDatabase, decodeRows, epochOf, whenSome } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/wire"
import { and, asc, desc, eq, sql, type SQL } from "drizzle-orm"
import { Effect } from "effect"

import {
  apdexSatisfiedSql,
  apdexToleratedSql,
  durationMsSql,
  failureConditionSql,
  miserableUserSql,
  sliceOffsetPage,
  textSearchSql,
  transactionNameSql,
  windowConditions,
} from "./filters.ts"
import { MISERY_ALPHA, MISERY_BETA } from "./metrics.ts"
import {
  TransactionEventItemSchema,
  TransactionSummaryItemSchema,
  type SortDirection,
  type TransactionEventSort,
  type TransactionSort,
} from "./model.ts"
import { spans } from "./schema.ts"
import type { ListTransactionEventsQuery, ListTransactionsQuery } from "./trace-store.ts"
import { aggregateColumns, toOverview } from "./transaction-aggregates.ts"

const decodeTransactionSummaries = decodeRows(TransactionSummaryItemSchema)
const decodeTransactionEvents = decodeRows(TransactionEventItemSchema)

const TRANSACTION_ORDER_EXPRS: Record<TransactionSort, () => SQL> = {
  count: () => sql`count(*)`,
  tpm: () => sql`count(*)`,
  avg: () => sql`avg(${durationMsSql})`,
  p50: () => sql`percentile_cont(0.5) within group (order by ${durationMsSql})`,
  p75: () => sql`percentile_cont(0.75) within group (order by ${durationMsSql})`,
  p95: () => sql`percentile_cont(0.95) within group (order by ${durationMsSql})`,
  p99: () => sql`percentile_cont(0.99) within group (order by ${durationMsSql})`,
  failure_rate: () =>
    sql`count(*) filter (where ${failureConditionSql})::double precision / count(*)::double precision`,
  apdex: () =>
    sql`(count(*) filter (where ${apdexSatisfiedSql})::double precision + count(*) filter (where ${apdexToleratedSql})::double precision * 0.5) / count(*)::double precision`,
  users: () => sql`count(distinct ${spans.userKey}) filter (where ${spans.userKey} is not null)`,
  user_misery: () =>
    sql`case when count(distinct ${spans.userKey}) filter (where ${spans.userKey} is not null) = 0 then 0.0 else (count(distinct ${spans.userKey}) filter (where ${miserableUserSql})::double precision + ${MISERY_ALPHA}) / (count(distinct ${spans.userKey}) filter (where ${spans.userKey} is not null)::double precision + ${MISERY_ALPHA + MISERY_BETA}) end`,
}

const transactionOrderExpr = (sort: TransactionSort): SQL => TRANSACTION_ORDER_EXPRS[sort]()

const ordered = (expr: SQL, direction: SortDirection): SQL =>
  direction === "asc" ? asc(expr) : desc(expr)

export const listTransactionsQuery = Effect.fn("TraceStore.listTransactions")(function* (
  projectId: ProjectId,
  query: ListTransactionsQuery,
) {
  const windowSeconds = Math.max(1, query.end - query.start)
  const db = yield* Db
  const rows = yield* db
    .select({
      transaction: transactionNameSql,
      op: sql<
        string | null
      >`mode() within group (order by ${spans.op}) filter (where ${spans.op} is not null)`,
      ...aggregateColumns,
    })
    .from(spans)
    .where(and(...windowConditions(projectId, query, true), textSearchSql(query.query)))
    .groupBy(sql`1`)
    .orderBy(ordered(transactionOrderExpr(query.sort), query.direction), asc(sql`1`))
    .limit(query.limit + 1)
    .offset(query.offset)
    .pipe(atDatabase)

  const page = sliceOffsetPage(rows, query.limit, query.offset)
  const items = yield* decodeTransactionSummaries(
    page.items.map((row) => ({
      transaction: row.transaction,
      op: row.op,
      ...toOverview(row, windowSeconds),
    })),
  )
  return { items, nextOffset: page.nextOffset }
})

const eventOrder = (sort: TransactionEventSort, direction: SortDirection): SQL[] => {
  const orderFn = direction === "asc" ? asc : desc
  return sort === "duration"
    ? [orderFn(durationMsSql), orderFn(spans.startTimestamp), orderFn(spans.spanId)]
    : [orderFn(spans.startTimestamp), orderFn(spans.spanId)]
}

export const listTransactionEventsQuery = Effect.fn("TraceStore.listTransactionEvents")(function* (
  projectId: ProjectId,
  query: ListTransactionEventsQuery,
) {
  const db = yield* Db
  const rows = yield* db
    .select({
      event_id: spans.transactionEventId,
      trace_id: spans.traceId,
      span_id: spans.spanId,
      transaction: transactionNameSql,
      op: spans.op,
      status: spans.status,
      start_timestamp: epochOf(spans.startTimestamp),
      end_timestamp: epochOf(spans.endTimestamp),
      duration_ms: durationMsSql.mapWith(Number),
      release: spans.release,
      environment: spans.environment,
      user_key: spans.userKey,
      measurements: spans.measurements,
    })
    .from(spans)
    .where(
      and(
        ...windowConditions(projectId, query, true),
        whenSome(query.transaction, (name) => sql`${transactionNameSql} = ${name}`),
        whenSome(query.status, (status) => eq(spans.status, status)),
      ),
    )
    .orderBy(...eventOrder(query.sort, query.direction))
    .limit(query.limit + 1)
    .offset(query.offset)
    .pipe(atDatabase)

  const page = sliceOffsetPage(rows, query.limit, query.offset)
  return { items: yield* decodeTransactionEvents(page.items), nextOffset: page.nextOffset }
})
