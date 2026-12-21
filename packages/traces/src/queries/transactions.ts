import {
  Db,
  atDatabase,
  decodeRow,
  decodeRows,
  epochIntervals,
  epochOf,
  whenSome,
  type Queryable,
} from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { and, asc, desc, eq, sql, type SQL } from "drizzle-orm"
import { Effect, Option } from "effect"

import {
  MISERY_ALPHA,
  MISERY_BETA,
  computeApdex,
  computeFailureRate,
  computeTpm,
  computeUserMisery,
  defaultIntervalSeconds,
  isBucketIncomplete,
} from "../metrics.ts"
import {
  TransactionEventItemSchema,
  TransactionStatsSchema,
  TransactionSummaryItemSchema,
  type PerformanceBucket,
  type SortDirection,
  type TransactionEventSort,
  type TransactionSort,
  type WebVitalKey,
  type WebVitalSummary,
} from "../model.ts"
import type {
  ListTransactionEventsQuery,
  ListTransactionsQuery,
  TransactionStatsQuery,
} from "../service.ts"
import { spans } from "../tables.ts"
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
} from "./shared.ts"

const decodeTransactionSummaries = decodeRows(TransactionSummaryItemSchema)
const decodeTransactionEvents = decodeRows(TransactionEventItemSchema)
const decodeTransactionStats = decodeRow(TransactionStatsSchema)

const VITAL_SPECS: readonly {
  readonly key: WebVitalKey
  readonly meh: number
  readonly poor: number
}[] = [
  { key: "lcp", meh: 2500, poor: 4000 },
  { key: "fcp", meh: 1000, poor: 3000 },
  { key: "cls", meh: 0.1, poor: 0.25 },
  { key: "inp", meh: 200, poor: 500 },
  { key: "ttfb", meh: 800, poor: 1800 },
]

const latencyColumns = {
  count: sql<number>`count(*)::int`.mapWith(Number),
  avg: sql<number>`coalesce(avg(${durationMsSql}), 0)::double precision`.mapWith(Number),
  p50: sql<number>`coalesce(percentile_cont(0.5) within group (order by ${durationMsSql}), 0)::double precision`.mapWith(
    Number,
  ),
  p75: sql<number>`coalesce(percentile_cont(0.75) within group (order by ${durationMsSql}), 0)::double precision`.mapWith(
    Number,
  ),
  p95: sql<number>`coalesce(percentile_cont(0.95) within group (order by ${durationMsSql}), 0)::double precision`.mapWith(
    Number,
  ),
  p99: sql<number>`coalesce(percentile_cont(0.99) within group (order by ${durationMsSql}), 0)::double precision`.mapWith(
    Number,
  ),
  failureCount: sql<number>`count(*) filter (where ${failureConditionSql})::int`.mapWith(Number),
}

const aggregateColumns = {
  ...latencyColumns,
  satisfiedCount: sql<number>`count(*) filter (where ${apdexSatisfiedSql})::int`.mapWith(Number),
  toleratedCount: sql<number>`count(*) filter (where ${apdexToleratedSql})::int`.mapWith(Number),
  userCount:
    sql<number>`count(distinct ${spans.userKey}) filter (where ${spans.userKey} is not null)::int`.mapWith(
      Number,
    ),
  miserableUserCount:
    sql<number>`count(distinct ${spans.userKey}) filter (where ${miserableUserSql})::int`.mapWith(
      Number,
    ),
}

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

const toOverview = (
  row: {
    readonly count: number
    readonly avg: number
    readonly p50: number
    readonly p75: number
    readonly p95: number
    readonly p99: number
    readonly failureCount: number
    readonly satisfiedCount: number
    readonly toleratedCount: number
    readonly userCount: number
    readonly miserableUserCount: number
  },
  windowSeconds: number,
) => ({
  count: row.count,
  tpm: computeTpm(row.count, windowSeconds),
  avg: row.avg,
  p50: row.p50,
  p75: row.p75,
  p95: row.p95,
  p99: row.p99,
  failure_count: row.failureCount,
  failure_rate: computeFailureRate(row.failureCount, row.count),
  apdex: computeApdex(row.satisfiedCount, row.toleratedCount, row.count),
  user_count: row.userCount,
  user_misery: computeUserMisery(row.miserableUserCount, row.userCount),
})

export const listTransactionsQuery = Effect.fn("TraceStore.listTransactions")(function* (
  projectId: ProjectId,
  query: ListTransactionsQuery,
) {
  const windowSeconds = Math.max(1, query.end - query.start)
  const rows = yield* (yield* Db)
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

const vitalValueSql = (key: WebVitalKey) =>
  sql<
    number | null
  >`case when jsonb_typeof(${spans.measurements} -> ${key}) = 'number' then (${spans.measurements} ->> ${key})::double precision end`

const queryVitals = Effect.fnUntraced(function* (db: Queryable, where: SQL | undefined) {
  const selectFields = Object.fromEntries(
    VITAL_SPECS.flatMap(({ key, meh, poor }) => {
      const value = vitalValueSql(key)
      return [
        [`${key}_count`, sql<number>`count(${value})::int`.mapWith(Number)],
        [
          `${key}_p75`,
          sql<number>`coalesce(percentile_cont(0.75) within group (order by ${value}), 0)::double precision`.mapWith(
            Number,
          ),
        ],
        [
          `${key}_good`,
          sql<number>`count(*) filter (where ${value} < ${meh})::int`.mapWith(Number),
        ],
        [
          `${key}_meh`,
          sql<number>`count(*) filter (where ${value} >= ${meh} and ${value} < ${poor})::int`.mapWith(
            Number,
          ),
        ],
        [
          `${key}_poor`,
          sql<number>`count(*) filter (where ${value} >= ${poor})::int`.mapWith(Number),
        ],
      ]
    }),
  )
  const [row] = yield* db.select(selectFields).from(spans).where(where).pipe(atDatabase)
  if (row === undefined) return [] as WebVitalSummary[]

  const vitals: WebVitalSummary[] = []
  for (const { key } of VITAL_SPECS) {
    const count = row[`${key}_count`] ?? 0
    if (count <= 0) continue
    vitals.push({
      key,
      count,
      p75: row[`${key}_p75`] ?? 0,
      good: row[`${key}_good`] ?? 0,
      meh: row[`${key}_meh`] ?? 0,
      poor: row[`${key}_poor`] ?? 0,
    })
  }
  return vitals
})

const querySeries = Effect.fnUntraced(function* (
  db: Queryable,
  where: SQL | undefined,
  query: TransactionStatsQuery,
  intervalSeconds: number,
) {
  const bucket = sql`date_bin(make_interval(secs => ${intervalSeconds}), ${spans.startTimestamp}, to_timestamp(0))`
  const rows = yield* db
    .select({
      timestamp: sql<number>`extract(epoch from ${bucket})::int`.mapWith(Number),
      ...latencyColumns,
    })
    .from(spans)
    .where(where)
    .groupBy(sql`1`)
    .orderBy(asc(sql`1`))
    .pipe(atDatabase)

  const byTimestamp = new Map(rows.map((row) => [row.timestamp, row]))
  return epochIntervals(query.start, query.end, intervalSeconds).map(
    (timestamp): PerformanceBucket => {
      const row = byTimestamp.get(timestamp)
      const count = row?.count ?? 0
      const failureCount = row?.failureCount ?? 0
      return {
        timestamp,
        count,
        tpm: computeTpm(count, intervalSeconds),
        avg: row?.avg ?? 0,
        p50: row?.p50 ?? 0,
        p75: row?.p75 ?? 0,
        p95: row?.p95 ?? 0,
        p99: row?.p99 ?? 0,
        failure_count: failureCount,
        failure_rate: computeFailureRate(failureCount, count),
        incomplete: isBucketIncomplete(
          timestamp,
          intervalSeconds,
          query.start,
          query.end,
          query.now,
        ),
      }
    },
  )
})

export const getTransactionStatsQuery = Effect.fn("TraceStore.getTransactionStats")(function* (
  projectId: ProjectId,
  query: TransactionStatsQuery,
) {
  const db = yield* Db
  const windowSeconds = Math.max(1, query.end - query.start)
  const intervalSeconds = Option.getOrElse(query.intervalSeconds, () =>
    defaultIntervalSeconds(windowSeconds),
  )
  const where = and(
    ...windowConditions(projectId, query, true),
    whenSome(query.transaction, (name) => sql`${transactionNameSql} = ${name}`),
  )

  const [[overviewRow], vitals, series] = yield* Effect.all(
    [
      db.select(aggregateColumns).from(spans).where(where).pipe(atDatabase),
      queryVitals(db, where),
      querySeries(db, where, query, intervalSeconds),
    ],
    { concurrency: 3 },
  )

  const overview = toOverview(
    overviewRow ?? {
      count: 0,
      avg: 0,
      p50: 0,
      p75: 0,
      p95: 0,
      p99: 0,
      failureCount: 0,
      satisfiedCount: 0,
      toleratedCount: 0,
      userCount: 0,
      miserableUserCount: 0,
    },
    windowSeconds,
  )

  return yield* decodeTransactionStats({
    start: Math.floor(query.start),
    end: Math.floor(query.end),
    interval_seconds: intervalSeconds,
    overview,
    vitals,
    series,
  })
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
  const rows = yield* (yield* Db)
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
