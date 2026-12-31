import {
  Db,
  atDatabase,
  decodeRow,
  epochIntervals,
  whenSome,
  type Queryable,
} from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { and, asc, sql, type SQL } from "drizzle-orm"
import { Effect, Option } from "effect"

import {
  VITAL_SPECS,
  computeFailureRate,
  computeTpm,
  defaultIntervalSeconds,
  isBucketIncomplete,
} from "../metrics.ts"
import {
  TransactionStatsSchema,
  type PerformanceBucket,
  type WebVitalKey,
  type WebVitalSummary,
} from "../model.ts"
import type { TransactionStatsQuery } from "../service.ts"
import { spans } from "../tables.ts"
import { transactionNameSql, windowConditions } from "./filters.ts"
import { aggregateColumns, latencyColumns, toOverview } from "./transaction-aggregates.ts"

const decodeTransactionStats = decodeRow(TransactionStatsSchema)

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
      timestamp: sql<number>`extract(epoch from ${bucket})::double precision`.mapWith(Number),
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
