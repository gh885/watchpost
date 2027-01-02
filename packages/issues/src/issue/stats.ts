import { events } from "@watchpost/eventstore/db"
import { InvalidError } from "@watchpost/failure"
import { type Queryable, atDatabase, nowEpochSeconds, toDate } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/wire"
import { and, count, countDistinct, eq, gte, inArray, isNotNull, lt, sql } from "drizzle-orm"
import { Duration, Effect, Option } from "effect"

import { decodeIssue } from "./codecs.ts"
import type { FactScope, FactSource } from "./fact-scope.ts"
import type { RecordOccurrenceInput, TimeWindowOptions } from "./issue-store.ts"
import type { IssueCategory, IssueTrendRange } from "./model.ts"
import { issueOccurrences, issues } from "./schema.ts"

const DEFAULT_WINDOW_SECONDS = Duration.toSeconds(Duration.days(14))
const TREND_BUCKETS = {
  "24h": { seconds: Duration.toSeconds(Duration.hours(1)), count: 24 },
  "14d": { seconds: Duration.toSeconds(Duration.days(1)), count: 14 },
} as const

const trendBuckets = (
  trend: IssueTrendRange,
  { start, end }: { readonly start: number; readonly end: number },
) => {
  if (trend === "auto") {
    const points = 28
    return { start, count: points, seconds: Math.max(1, Math.ceil((end - start) / points)) }
  }
  const { count: points, seconds } = TREND_BUCKETS[trend]
  return {
    start: Math.max(0, end - seconds * points),
    count: Math.min(points, Math.ceil(end / seconds)),
    seconds,
  }
}

export const resolveWindow = Effect.fnUntraced(function* (
  options: TimeWindowOptions,
  floorNow: boolean,
) {
  const rawNow = yield* nowEpochSeconds
  const end = Option.getOrElse(options.end, () => (floorNow ? Math.floor(rawNow) : rawNow))
  const start = Option.getOrElse(options.start, () => Math.max(0, end - DEFAULT_WINDOW_SECONDS))
  if (start > end) return yield* new InvalidError({ detail: "统计开始时间不能晚于结束时间" })
  return { start, end }
})

export type IssueStatEntry = {
  users: number
  periodEvents: number
  periodUsers: number
  trend: number[]
  trendStart: number
  trendInterval: number
}

export type IssueEvidenceEntry = Pick<
  RecordOccurrenceInput,
  "subtitle" | "evidenceData" | "evidenceDisplay"
>

export const latestOccurrences = Effect.fn("issues.latestOccurrences")(function* (
  db: Queryable,
  projectId: ProjectId,
  ids: readonly string[],
) {
  if (ids.length === 0) return new Map<string, IssueEvidenceEntry>()
  const rows = yield* db
    .select({
      issueId: issueOccurrences.issueId,
      subtitle: issueOccurrences.subtitle,
      evidenceData: issueOccurrences.evidenceData,
      evidenceDisplay: issueOccurrences.evidenceDisplay,
    })
    .from(issueOccurrences)
    .innerJoin(
      issues,
      and(
        eq(issues.id, issueOccurrences.issueId),
        eq(issues.projectId, issueOccurrences.projectId),
        eq(issues.representativeEventId, issueOccurrences.eventId),
      ),
    )
    .where(and(eq(issueOccurrences.projectId, projectId), inArray(issueOccurrences.issueId, ids)))
  return new Map<string, IssueEvidenceEntry>(
    rows.map((row) => [
      row.issueId,
      {
        subtitle: row.subtitle,
        evidenceData: row.evidenceData,
        evidenceDisplay: row.evidenceDisplay,
      },
    ]),
  )
}, atDatabase)

export const withIssueStats = (
  row: Record<string, unknown>,
  entry?: IssueStatEntry,
  evidence?: IssueEvidenceEntry,
) =>
  decodeIssue({
    ...row,
    subtitle: evidence?.subtitle ?? null,
    evidence_display: evidence?.evidenceDisplay ?? null,
    evidence_data: evidence?.evidenceData ?? null,
    user_count: entry?.users ?? null,
    period_count: entry?.periodEvents ?? null,
    period_user_count: entry?.periodUsers ?? null,
    trend: entry?.trend ?? null,
    trend_start: entry?.trendStart ?? null,
    trend_interval: entry?.trendInterval ?? null,
  })

const collectSourceStats = Effect.fnUntraced(function* (
  db: Queryable,
  source: FactSource,
  projectId: ProjectId,
  ids: readonly string[],
  bucket: ReturnType<typeof trendBuckets>,
  window: { readonly start: number; readonly end: number },
  filter: FactScope,
  stats: Map<string, IssueStatEntry>,
) {
  const end = toDate(window.end)
  const scope = and(eq(source.projectId, projectId), inArray(source.issueId, ids), filter(source))
  const period = and(gte(source.timestamp, toDate(window.start)), lt(source.timestamp, end))
  const bucketExpr =
    sql<number>`floor((extract(epoch from ${source.timestamp}) - ${bucket.start}) / ${bucket.seconds})::int`.as(
      "trend_bucket",
    )
  const [trendRows, periodRows, userRows] = yield* Effect.all(
    [
      db
        .select({ issueId: source.issueId, bucket: bucketExpr, events: count() })
        .from(source)
        .where(and(scope, gte(source.timestamp, toDate(bucket.start)), lt(source.timestamp, end)))
        .groupBy(source.issueId, bucketExpr),
      db
        .select({
          issueId: source.issueId,
          periodEvents: count(),
          periodUsers: countDistinct(source.userKey),
        })
        .from(source)
        .where(and(scope, period))
        .groupBy(source.issueId),
      db
        .select({ issueId: source.issueId, users: countDistinct(source.userKey) })
        .from(source)
        .where(and(scope, isNotNull(source.userKey)))
        .groupBy(source.issueId),
    ],
    { concurrency: 3 },
  )
  for (const row of trendRows) {
    const entry = stats.get(row.issueId)
    if (entry !== undefined && row.bucket >= 0 && row.bucket < bucket.count) {
      entry.trend[row.bucket] = (entry.trend[row.bucket] ?? 0) + row.events
    }
  }
  for (const row of periodRows) {
    const entry = stats.get(row.issueId)
    if (entry !== undefined) {
      entry.periodEvents += row.periodEvents
      entry.periodUsers += row.periodUsers
    }
  }
  for (const row of userRows) {
    const entry = stats.get(row.issueId)
    if (entry !== undefined) entry.users += row.users
  }
})

export const issueStats = Effect.fn("issues.stats")(function* (
  db: Queryable,
  projectId: ProjectId,
  targets: readonly { readonly id: string; readonly category: IssueCategory }[],
  trend: IssueTrendRange,
  window: { readonly start: number; readonly end: number },
  filter: FactScope,
) {
  const bucket = trendBuckets(trend, window)
  const stats = new Map<string, IssueStatEntry>(
    targets.map(({ id }) => [
      id,
      {
        users: 0,
        periodEvents: 0,
        periodUsers: 0,
        trend: Array.from({ length: bucket.count }, () => 0),
        trendStart: bucket.start,
        trendInterval: bucket.seconds,
      },
    ]),
  )
  const errorIds = targets
    .filter((target) => target.category !== "performance")
    .map((target) => target.id)
  const performanceIds = targets
    .filter((target) => target.category === "performance")
    .map((target) => target.id)
  yield* Effect.all(
    [
      errorIds.length > 0
        ? collectSourceStats(db, events, projectId, errorIds, bucket, window, filter, stats)
        : Effect.void,
      performanceIds.length > 0
        ? collectSourceStats(
            db,
            issueOccurrences,
            projectId,
            performanceIds,
            bucket,
            window,
            filter,
            stats,
          )
        : Effect.void,
    ],
    { concurrency: 2 },
  )
  return stats
}, atDatabase)
