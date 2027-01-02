import { CorruptError } from "@watchpost/failure"
import { Database, Db, atDatabase, decodeRow, epochBuckets, whenSome } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/wire"
import { and, sql } from "drizzle-orm"
import { Effect, Option } from "effect"

import { transactionNameSql, windowConditions } from "./filters.ts"
import {
  VITAL_SPECS,
  computeFailureRate,
  computeTpm,
  defaultIntervalSeconds,
  isBucketIncomplete,
} from "./metrics.ts"
import { TransactionStatsSchema, type PerformanceBucket } from "./model.ts"
import { spans } from "./schema.ts"
import type { TransactionStatsQuery } from "./trace-store.ts"
import { aggregateColumns, latencyColumns, toOverview } from "./transaction-aggregates.ts"

const decodeTransactionStats = decodeRow(TransactionStatsSchema)

const vitalColumns = Object.fromEntries(
  VITAL_SPECS.flatMap(({ key, meh, poor }) => {
    const value = sql`case when jsonb_typeof(${spans.measurements} -> ${key}) = 'number' then (${spans.measurements} ->> ${key})::double precision end`
    return [
      [`${key}_count`, sql<number>`count(${value})::int`.mapWith(Number)],
      [
        `${key}_p75`,
        sql<number>`percentile_cont(0.75) within group (order by ${value})`.mapWith(Number),
      ],
      [`${key}_good`, sql<number>`count(*) filter (where ${value} < ${meh})::int`.mapWith(Number)],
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
    ] as const
  }),
)

export const getTransactionStatsQuery = Effect.fn("TraceStore.getTransactionStats")(function* (
  projectId: ProjectId,
  query: TransactionStatsQuery,
) {
  const windowSeconds = query.end - query.start
  const intervalSeconds = Option.getOrElse(query.intervalSeconds, () =>
    defaultIntervalSeconds(windowSeconds),
  )
  const buckets = yield* epochBuckets(spans.startTimestamp, query.start, query.end, intervalSeconds)
  const where = and(
    ...windowConditions(projectId, query, true),
    whenSome(query.transaction, (name) => sql`${transactionNameSql} = ${name}`),
  )
  const database = yield* Database
  const snapshot = yield* database.transaction(
    Effect.gen(function* () {
      const db = yield* Db
      yield* db
        .execute(sql`set transaction isolation level repeatable read read only`)
        .pipe(atDatabase)
      const [summary] = yield* db
        .select({ ...aggregateColumns, vitals: vitalColumns })
        .from(spans)
        .where(where)
        .pipe(atDatabase)
      if (summary === undefined) return yield* new CorruptError({ reason: "缺少事务聚合结果" })
      const rows = yield* db
        .select({ timestamp: buckets.timestamp, ...latencyColumns })
        .from(spans)
        .where(where)
        .groupBy(sql`1`)
        .pipe(atDatabase)
      return { summary, rows }
    }),
  )
  const { summary, rows } = snapshot
  const byTimestamp = new Map(rows.map((row) => [row.timestamp, row]))
  const series = buckets.intervals.map((timestamp): PerformanceBucket => {
    const row = byTimestamp.get(timestamp)
    const count = row?.count ?? 0
    const failureCount = row?.failureCount ?? 0
    const coveredSeconds =
      Math.min(timestamp + intervalSeconds, query.end) - Math.max(timestamp, query.start)
    return {
      timestamp,
      count,
      tpm: computeTpm(count, coveredSeconds),
      avg: row?.avg ?? 0,
      p50: row?.p50 ?? 0,
      p75: row?.p75 ?? 0,
      p95: row?.p95 ?? 0,
      p99: row?.p99 ?? 0,
      failure_count: failureCount,
      failure_rate: computeFailureRate(failureCount, count),
      incomplete: isBucketIncomplete(timestamp, intervalSeconds, query.start, query.end, query.now),
    }
  })
  const vitals = VITAL_SPECS.map(({ key }) => ({
    key,
    count: summary.vitals[`${key}_count`],
    p75: summary.vitals[`${key}_p75`],
    good: summary.vitals[`${key}_good`],
    meh: summary.vitals[`${key}_meh`],
    poor: summary.vitals[`${key}_poor`],
  })).filter(({ count }) => count !== 0)
  return yield* decodeTransactionStats({
    start: query.start,
    end: query.end,
    interval_seconds: intervalSeconds,
    overview: toOverview(summary, windowSeconds),
    vitals,
    series,
  })
})
