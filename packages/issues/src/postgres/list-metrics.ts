import { UnavailableError, withCause } from "@watchpost/model"
import type { IssueTrendRange } from "../model.ts"
import type { ProjectId } from "@watchpost/projects/model"
import { toDate, type Queryable } from "@watchpost/postgres"
import { and, count, countDistinct, eq, exists, gte, inArray, lt, sql, type SQL } from "drizzle-orm"
import { Effect, Option } from "effect"
import type { IssueError } from "../issue-store.ts"
import type { EventTable } from "./event-table.ts"
import { issues } from "./schema.ts"

const toUnavailable = (cause: unknown): IssueError => withCause(new UnavailableError(), cause)

export const eventMatch = (db: Queryable, events: EventTable, condition: SQL | undefined) =>
  db
    .select({ one: sql`1` })
    .from(events)
    .where(and(eq(events.issueId, issues.id), eq(events.projectId, issues.projectId), condition))

export const DEFAULT_SEARCH_WINDOW_SECONDS = 14 * 86400

const TREND_BUCKETS = {
  "24h": { seconds: 3600, count: 24 },
  "14d": { seconds: 86400, count: 14 },
} as const

export type IssueMetrics = {
  readonly inWindow: SQL
  readonly currentWindow: SQL | undefined
  readonly currentEvents: ReturnType<typeof sql>
  readonly previousEvents: ReturnType<typeof sql>
  readonly usersInPeriod: ReturnType<typeof sql>
  readonly trendGrowth: ReturnType<typeof sql>
}

export const listMetrics = (
  db: Queryable,
  events: EventTable,
  input: {
    readonly environmentScope: readonly string[]
    readonly startDate: Date
    readonly referenceDate: Date
    readonly previousStart: Date
  },
): IssueMetrics => {
  const scope = and(eq(events.issueId, issues.id), eq(events.projectId, issues.projectId))
  const window = (from: Date, to: Date) =>
    and(
      gte(events.timestamp, from),
      lt(events.timestamp, to),
      input.environmentScope.length > 0
        ? inArray(events.environment, input.environmentScope)
        : undefined,
    )
  const currentWindow = window(input.startDate, input.referenceDate)
  const metric = (value: SQL<number>, condition: SQL | undefined) =>
    sql<number>`(${db.select({ value }).from(events).where(and(scope, condition))})`.mapWith(Number)
  const currentEvents = metric(count(), currentWindow)
  const previousEvents = metric(count(), window(input.previousStart, input.startDate))
  const usersInPeriod = metric(countDistinct(events.userKey), currentWindow)
  const trendGrowth = sql<number>`greatest(0, ${currentEvents} - ${previousEvents})`.mapWith(Number)
  return {
    currentWindow,
    inWindow: exists(eventMatch(db, events, currentWindow)),
    currentEvents,
    previousEvents,
    usersInPeriod,
    trendGrowth,
  }
}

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
  const start = toDate(startSeconds)
  const periodStart = toDate(window.start)
  const scope = and(
    eq(events.projectId, projectId),
    inArray(events.issueId, ids),
    environments.length > 0 ? inArray(events.environment, environments) : undefined,
    Option.match(release, {
      onNone: () => undefined,
      onSome: (value) => eq(events.release, value),
    }),
  )
  const period = and(gte(events.timestamp, periodStart), lt(events.timestamp, end))
  const bucketExpr =
    sql<number>`floor((extract(epoch from ${events.timestamp}) - ${startSeconds}) / ${bucket.seconds})::int`.as(
      "trend_bucket",
    )
  const trendRows = yield* db
    .select({ issueId: events.issueId, bucket: bucketExpr, events: count() })
    .from(events)
    .where(and(scope, gte(events.timestamp, start), lt(events.timestamp, end)))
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
  const stats = new Map<
    string,
    {
      users: number
      periodEvents: number
      periodUsers: number
      trend: number[]
      trendStart: number
      trendInterval: number
    }
  >(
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
    const index = row.bucket
    if (entry !== undefined && index >= 0 && index < bucket.count) {
      entry.trend[index] = row.events
    }
  }
  for (const row of userRows) {
    const entry = stats.get(row.issueId)
    if (entry !== undefined) {
      entry.users = row.users
      entry.periodEvents = row.periodEvents
      entry.periodUsers = row.periodUsers
    }
  }
  return stats
}, Effect.mapError(toUnavailable))
