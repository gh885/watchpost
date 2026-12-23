import { sql } from "drizzle-orm"

import { computeApdex, computeFailureRate, computeTpm, computeUserMisery } from "../metrics.ts"
import { spans } from "../tables.ts"
import {
  apdexSatisfiedSql,
  apdexToleratedSql,
  durationMsSql,
  failureConditionSql,
  miserableUserSql,
} from "./filters.ts"

export const latencyColumns = {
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

export const aggregateColumns = {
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

export const toOverview = (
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
