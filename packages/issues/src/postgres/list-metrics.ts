import type { IssueId } from "../model.ts"
import type { ProjectId } from "@watchpost/projects/model"
import type { Queryable } from "@watchpost/postgres"
import { sql } from "drizzle-orm"
import { Effect, Option } from "effect"
import { IssueError, type IssueTrendRange } from "../issue-store.ts"
import { issues } from "./schema.ts"

export const toSeconds = (timestamp: number): Date => new Date(timestamp * 1000)

const toUnavailable = (cause: unknown): IssueError => new IssueError({ code: "Unavailable", cause })

export const valueList = (values: readonly string[]) =>
  sql.join(
    values.map((value) => sql`${value}`),
    sql`, `,
  )

export const envExists = (values: readonly string[]) =>
  sql`exists (select 1 from events e where e.issue_id = ${issues.id} and e.project_id = ${issues.projectId} and e.environment in (${valueList(values)}))`

export const DEFAULT_SEARCH_WINDOW_SECONDS = 14 * 86400

const TREND_BUCKETS = {
  "24h": { seconds: 3600, count: 24 },
  "14d": { seconds: 86400, count: 14 },
} as const

export type IssueMetrics = {
  readonly eventScope: ReturnType<typeof sql>
  readonly eventEnvironment: ReturnType<typeof sql>
  readonly previousStart: Date
  readonly currentEvents: ReturnType<typeof sql>
  readonly previousEvents: ReturnType<typeof sql>
  readonly usersInPeriod: ReturnType<typeof sql>
  readonly trendGrowth: ReturnType<typeof sql>
}

export const listMetrics = (input: {
  readonly projectId: ProjectId
  readonly environmentScope: readonly string[]
  readonly startDate: Date
  readonly referenceDate: Date
  readonly previousStart: Date
}): IssueMetrics => {
  const eventScope = sql`e.issue_id = ${issues.id} and e.project_id = ${issues.projectId}`
  const eventEnvironment =
    input.environmentScope.length > 0
      ? sql`and e.environment in (${valueList(input.environmentScope)})`
      : sql``
  const eventCount = (from: Date, to: Date) =>
    sql`(select count(*) from events e where ${eventScope} and e."timestamp" >= ${from} and e."timestamp" < ${to} ${eventEnvironment})`
  const currentEvents = eventCount(input.startDate, input.referenceDate)
  const previousEvents = eventCount(input.previousStart, input.startDate)
  const usersInPeriod = sql<number>`(select count(distinct coalesce(e.payload->'user'->>'id', e.payload->'user'->>'username', e.payload->'user'->>'email', e.payload->'user'->>'ip_address'))::int from events e where ${eventScope} and e."timestamp" >= ${input.startDate} and e."timestamp" < ${input.referenceDate} ${eventEnvironment})`
  const trendGrowth = sql<number>`greatest(0, ${currentEvents} - ${previousEvents})::int`
  return {
    eventScope,
    eventEnvironment,
    previousStart: input.previousStart,
    currentEvents,
    previousEvents,
    usersInPeriod,
    trendGrowth,
  }
}

export const issueStats = Effect.fn("issues.stats")(function* (
  db: Queryable,
  projectId: ProjectId,
  ids: readonly IssueId[],
  trend: IssueTrendRange,
  window: { readonly start: number; readonly end: number },
  environments: readonly string[],
  release: Option.Option<string> = Option.none(),
) {
  const bucket =
    trend === "auto"
      ? { seconds: Math.max(1, Math.ceil((window.end - window.start) / 28)), count: 28 }
      : TREND_BUCKETS[trend]
  const end = toSeconds(window.end)
  const startSeconds = trend === "auto" ? window.start : window.end - bucket.seconds * bucket.count
  const start = toSeconds(startSeconds)
  const periodStart = toSeconds(window.start)
  const environmentScope =
    environments.length > 0 ? sql`and environment in (${valueList(environments)})` : sql``
  const releaseScope = Option.match(release, {
    onNone: () => sql``,
    onSome: (value) => sql`and release = ${value}`,
  })
  const scope = sql`project_id = ${projectId} ${environmentScope} ${releaseScope}`
  const inIds = sql.join(
    ids.map((id) => sql`${id}`),
    sql`, `,
  )
  const userIdentity = sql`coalesce(payload->'user'->>'id', payload->'user'->>'username', payload->'user'->>'email', payload->'user'->>'ip_address')`
  const bucketExpr =
    sql<number>`floor((extract(epoch from "timestamp") - ${startSeconds}) / ${bucket.seconds})::int`.as(
      "trend_bucket",
    )
  const trendRows = yield* db
    .select({
      issueId: sql<string>`issue_id`,
      bucket: bucketExpr,
      events: sql<number>`count(*)::int`,
    })
    .from(sql`events`)
    .where(
      sql`${scope} and issue_id in (${inIds}) and "timestamp" >= ${start} and "timestamp" < ${end}`,
    )
    .groupBy(sql`issue_id`, sql`trend_bucket`)
  const userRows = yield* db
    .select({
      issueId: sql<string>`issue_id`,
      users: sql<number>`count(distinct ${userIdentity})::int`,
      periodEvents: sql<number>`count(*) filter (where "timestamp" >= ${periodStart} and "timestamp" < ${end})::int`,
      periodUsers: sql<number>`count(distinct ${userIdentity}) filter (where "timestamp" >= ${periodStart} and "timestamp" < ${end})::int`,
    })
    .from(sql`events`)
    .where(sql`${scope} and issue_id in (${inIds})`)
    .groupBy(sql`issue_id`)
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
