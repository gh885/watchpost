import { type Queryable, atDatabase, toDate, whenSome } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { and, count, countDistinct, eq, exists, gte, inArray, lt, sql, type SQL } from "drizzle-orm"
import { DateTime, Duration, Effect, Option } from "effect"

import type { EventTable } from "../../event-table.ts"
import type { IssueTrendRange } from "../../model.ts"
import type { TimeWindowOptions } from "../../service.ts"
import { decodeIssue, issues } from "../../tables.ts"

const DEFAULT_WINDOW_SECONDS = Duration.toSeconds(Duration.days(14))
const TREND_BUCKETS = {
  "24h": { seconds: Duration.toSeconds(Duration.hours(1)), count: 24 },
  "14d": { seconds: Duration.toSeconds(Duration.days(1)), count: 14 },
} as const

export const resolveWindow = Effect.fnUntraced(function* (
  options: TimeWindowOptions,
  floorNow: boolean,
) {
  const rawNow = DateTime.toEpochMillis(yield* DateTime.now) / 1000
  const end = Option.getOrElse(options.end, () => (floorNow ? Math.floor(rawNow) : rawNow))
  const start = Option.getOrElse(options.start, () =>
    floorNow ? end - DEFAULT_WINDOW_SECONDS : Math.max(0, end - DEFAULT_WINDOW_SECONDS),
  )
  return { start, end }
})

export const eventMatch = (db: Queryable, events: EventTable, condition: SQL | undefined) =>
  db
    .select({ one: sql`1` })
    .from(events)
    .where(and(eq(events.issueId, issues.id), eq(events.projectId, issues.projectId), condition))

export type IssueStatEntry = {
  users: number
  periodEvents: number
  periodUsers: number
  trend: number[]
  trendStart: number
  trendInterval: number
}

export const withIssueStats = (row: Record<string, unknown>, entry?: IssueStatEntry) =>
  decodeIssue({
    ...row,
    user_count: entry?.users ?? null,
    period_count: entry?.periodEvents ?? null,
    period_user_count: entry?.periodUsers ?? null,
    trend: entry?.trend ?? null,
    trend_start: entry?.trendStart ?? null,
    trend_interval: entry?.trendInterval ?? null,
  })

export const listMetrics = ({
  db,
  events,
  environmentScope,
  startDate,
  referenceDate,
  previousStart,
}: {
  readonly db: Queryable
  readonly events: EventTable
  readonly environmentScope: readonly string[]
  readonly startDate: Date
  readonly referenceDate: Date
  readonly previousStart: Date
}) => {
  const scope = and(eq(events.issueId, issues.id), eq(events.projectId, issues.projectId))
  const window = (from: Date, to: Date) =>
    and(
      gte(events.timestamp, from),
      lt(events.timestamp, to),
      environmentScope.length > 0 ? inArray(events.environment, environmentScope) : undefined,
    )
  const currentWindow = window(startDate, referenceDate)
  const metric = (value: SQL<number>, condition: SQL | undefined) =>
    sql<number>`(${db.select({ value }).from(events).where(and(scope, condition))})`.mapWith(Number)
  const currentEvents = metric(count(), currentWindow)
  const previousEvents = metric(count(), window(previousStart, startDate))
  return {
    currentWindow,
    inWindow: exists(eventMatch(db, events, currentWindow)),
    currentEvents,
    previousEvents,
    usersInPeriod: metric(countDistinct(events.userKey), currentWindow),
    trendGrowth: sql<number>`greatest(0, ${currentEvents} - ${previousEvents})`.mapWith(Number),
  }
}

export type IssueMetrics = ReturnType<typeof listMetrics>

export const issueStats = Effect.fn("issues.stats")(function* (
  db: Queryable,
  events: EventTable,
  projectId: ProjectId,
  ids: readonly string[],
  trend: IssueTrendRange,
  window: { readonly start: number; readonly end: number },
  environments: readonly string[],
  release: Option.Option<string> = Option.none(),
) {
  const bucket =
    trend === "auto"
      ? { seconds: Math.max(1, Math.ceil((window.end - window.start) / 28)), count: 28 }
      : TREND_BUCKETS[trend]
  const end = toDate(window.end)
  const startSeconds = trend === "auto" ? window.start : window.end - bucket.seconds * bucket.count
  const scope = and(
    eq(events.projectId, projectId),
    inArray(events.issueId, ids),
    environments.length > 0 ? inArray(events.environment, environments) : undefined,
    whenSome(release, (value) => eq(events.release, value)),
  )
  const period = and(gte(events.timestamp, toDate(window.start)), lt(events.timestamp, end))
  const bucketExpr =
    sql<number>`floor((extract(epoch from ${events.timestamp}) - ${startSeconds}) / ${bucket.seconds})::int`.as(
      "trend_bucket",
    )
  const trendRows = yield* db
    .select({ issueId: events.issueId, bucket: bucketExpr, events: count() })
    .from(events)
    .where(and(scope, gte(events.timestamp, toDate(startSeconds)), lt(events.timestamp, end)))
    .groupBy(events.issueId, bucketExpr)
  const userRows = yield* db
    .select({
      issueId: events.issueId,
      users: countDistinct(events.userKey),
      periodEvents: sql<number>`count(*) filter (where ${period})`.mapWith(Number),
      periodUsers: sql<number>`count(distinct ${events.userKey}) filter (where ${period})`.mapWith(
        Number,
      ),
    })
    .from(events)
    .where(scope)
    .groupBy(events.issueId)
  const stats = new Map<string, IssueStatEntry>(
    ids.map((id) => [
      id,
      {
        users: 0,
        periodEvents: 0,
        periodUsers: 0,
        trend: Array.from({ length: bucket.count }, () => 0),
        trendStart: startSeconds,
        trendInterval: bucket.seconds,
      },
    ]),
  )
  for (const row of trendRows) {
    const entry = stats.get(row.issueId)
    if (entry !== undefined && row.bucket >= 0 && row.bucket < bucket.count) {
      entry.trend[row.bucket] = row.events
    }
  }
  for (const row of userRows) {
    const entry = stats.get(row.issueId)
    if (entry !== undefined) {
      Object.assign(entry, {
        users: row.users,
        periodEvents: row.periodEvents,
        periodUsers: row.periodUsers,
      })
    }
  }
  return stats
}, atDatabase)
