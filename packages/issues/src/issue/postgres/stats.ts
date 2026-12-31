import { type Queryable, atDatabase, nowEpochSeconds, toDate, whenSome } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { and, count, countDistinct, eq, gte, inArray, isNotNull, lt, sql } from "drizzle-orm"
import { Duration, Effect, Option } from "effect"

import { decodeIssue } from "../codecs.ts"
import type { EventTable } from "../event-table.ts"
import type { IssueCategory, IssueTrendRange } from "../model.ts"
import type { RecordOccurrenceInput, TimeWindowOptions } from "../service.ts"
import { issueOccurrences, issues } from "../tables.ts"

const DEFAULT_WINDOW_SECONDS = Duration.toSeconds(Duration.days(14))
const TREND_BUCKETS = {
  "24h": { seconds: Duration.toSeconds(Duration.hours(1)), count: 24 },
  "14d": { seconds: Duration.toSeconds(Duration.days(1)), count: 14 },
} as const

export const resolveWindow = Effect.fnUntraced(function* (
  options: TimeWindowOptions,
  floorNow: boolean,
) {
  const rawNow = yield* nowEpochSeconds
  const end = Option.getOrElse(options.end, () => (floorNow ? Math.floor(rawNow) : rawNow))
  const start = Option.getOrElse(options.start, () =>
    floorNow ? end - DEFAULT_WINDOW_SECONDS : Math.max(0, end - DEFAULT_WINDOW_SECONDS),
  )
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

type StatsSource = EventTable | typeof issueOccurrences

const collectSourceStats = Effect.fnUntraced(function* (
  db: Queryable,
  source: StatsSource,
  projectId: ProjectId,
  ids: readonly string[],
  bucket: { readonly seconds: number; readonly count: number },
  startSeconds: number,
  window: { readonly start: number; readonly end: number },
  environments: readonly string[],
  release: Option.Option<string>,
  stats: Map<string, IssueStatEntry>,
) {
  const end = toDate(window.end)
  const scope = and(
    eq(source.projectId, projectId),
    inArray(source.issueId, ids),
    environments.length > 0 ? inArray(source.environment, environments) : undefined,
    whenSome(release, (value) => eq(source.release, value)),
  )
  const period = and(gte(source.timestamp, toDate(window.start)), lt(source.timestamp, end))
  const bucketExpr =
    sql<number>`floor((extract(epoch from ${source.timestamp}) - ${startSeconds}) / ${bucket.seconds})::int`.as(
      "trend_bucket",
    )
  const [trendRows, periodRows, userRows] = yield* Effect.all(
    [
      db
        .select({ issueId: source.issueId, bucket: bucketExpr, events: count() })
        .from(source)
        .where(and(scope, gte(source.timestamp, toDate(startSeconds)), lt(source.timestamp, end)))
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
  events: EventTable,
  projectId: ProjectId,
  targets: readonly { readonly id: string; readonly category: IssueCategory }[],
  trend: IssueTrendRange,
  window: { readonly start: number; readonly end: number },
  environments: readonly string[],
  release: Option.Option<string> = Option.none(),
) {
  const bucket =
    trend === "auto"
      ? { seconds: Math.max(1, Math.ceil((window.end - window.start) / 28)), count: 28 }
      : TREND_BUCKETS[trend]
  const startSeconds = trend === "auto" ? window.start : window.end - bucket.seconds * bucket.count
  const stats = new Map<string, IssueStatEntry>(
    targets.map(({ id }) => [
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
  const errorIds = targets
    .filter((target) => target.category !== "performance")
    .map((target) => target.id)
  const performanceIds = targets
    .filter((target) => target.category === "performance")
    .map((target) => target.id)
  yield* Effect.all(
    [
      errorIds.length > 0
        ? collectSourceStats(
            db,
            events,
            projectId,
            errorIds,
            bucket,
            startSeconds,
            window,
            environments,
            release,
            stats,
          )
        : Effect.void,
      performanceIds.length > 0
        ? collectSourceStats(
            db,
            issueOccurrences,
            projectId,
            performanceIds,
            bucket,
            startSeconds,
            window,
            environments,
            release,
            stats,
          )
        : Effect.void,
    ],
    { concurrency: 2 },
  )
  return stats
}, atDatabase)
