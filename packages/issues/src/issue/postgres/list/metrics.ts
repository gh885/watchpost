import { type Queryable, atDatabase, toDate, whenSome } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { and, count, countDistinct, eq, exists, gte, inArray, lt, sql, type SQL } from "drizzle-orm"
import { DateTime, Duration, Effect, Option } from "effect"

import type { EventTable } from "../../event-table.ts"
import type {
  IssueCategory,
  IssueEvidenceData,
  IssueEvidenceDisplay,
  IssueTrendRange,
} from "../../model.ts"
import type { TimeWindowOptions } from "../../service.ts"
import { decodeIssue, issueOccurrences, issues } from "../../tables.ts"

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

export const occurrenceMatch = (db: Queryable, condition: SQL | undefined) =>
  db
    .select({ one: sql`1` })
    .from(issueOccurrences)
    .where(
      and(
        eq(issueOccurrences.issueId, issues.id),
        eq(issueOccurrences.projectId, issues.projectId),
        condition,
      ),
    )

export type IssueStatEntry = {
  users: number
  periodEvents: number
  periodUsers: number
  trend: number[]
  trendStart: number
  trendInterval: number
}

export type IssueEvidenceEntry = {
  readonly subtitle: string
  readonly evidenceData: IssueEvidenceData
  readonly evidenceDisplay: readonly IssueEvidenceDisplay[]
}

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
  const eventScope = and(eq(events.issueId, issues.id), eq(events.projectId, issues.projectId))
  const occurrenceScope = and(
    eq(issueOccurrences.issueId, issues.id),
    eq(issueOccurrences.projectId, issues.projectId),
  )
  const eventWindow = (from: Date, to: Date) =>
    and(
      gte(events.timestamp, from),
      lt(events.timestamp, to),
      environmentScope.length > 0 ? inArray(events.environment, environmentScope) : undefined,
    )
  const occurrenceWindow = (from: Date, to: Date) =>
    and(
      gte(issueOccurrences.timestamp, from),
      lt(issueOccurrences.timestamp, to),
      environmentScope.length > 0
        ? inArray(issueOccurrences.environment, environmentScope)
        : undefined,
    )
  const currentWindow = eventWindow(startDate, referenceDate)
  const currentOccurrenceWindow = occurrenceWindow(startDate, referenceDate)
  const metric = (
    eventValue: SQL<number>,
    eventCondition: SQL | undefined,
    occurrenceValue: SQL<number>,
    occurrenceCondition: SQL | undefined,
  ) =>
    sql<number>`case when ${issues.issueCategory} = 'performance' then (${db
      .select({ value: occurrenceValue })
      .from(issueOccurrences)
      .where(and(occurrenceScope, occurrenceCondition))}) else (${db
      .select({ value: eventValue })
      .from(events)
      .where(and(eventScope, eventCondition))}) end`.mapWith(Number)
  const currentEvents = metric(count(), currentWindow, count(), currentOccurrenceWindow)
  const previousEvents = metric(
    count(),
    eventWindow(previousStart, startDate),
    count(),
    occurrenceWindow(previousStart, startDate),
  )
  return {
    currentWindow,
    currentOccurrenceWindow,
    inWindow: sql`(${exists(eventMatch(db, events, currentWindow))} or ${exists(occurrenceMatch(db, currentOccurrenceWindow))})`,
    currentEvents,
    previousEvents,
    usersInPeriod: metric(
      countDistinct(events.userKey),
      currentWindow,
      countDistinct(issueOccurrences.userKey),
      currentOccurrenceWindow,
    ),
    trendGrowth: sql<number>`greatest(0, ${currentEvents} - ${previousEvents})`.mapWith(Number),
  }
}

export type IssueMetrics = ReturnType<typeof listMetrics>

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
  const trendRows = yield* db
    .select({ issueId: source.issueId, bucket: bucketExpr, events: count() })
    .from(source)
    .where(and(scope, gte(source.timestamp, toDate(startSeconds)), lt(source.timestamp, end)))
    .groupBy(source.issueId, bucketExpr)
  const userRows = yield* db
    .select({
      issueId: source.issueId,
      users: countDistinct(source.userKey),
      periodEvents: sql<number>`count(*) filter (where ${period})`.mapWith(Number),
      periodUsers: sql<number>`count(distinct ${source.userKey}) filter (where ${period})`.mapWith(
        Number,
      ),
    })
    .from(source)
    .where(scope)
    .groupBy(source.issueId)
  for (const row of trendRows) {
    const entry = stats.get(row.issueId)
    if (entry !== undefined && row.bucket >= 0 && row.bucket < bucket.count) {
      entry.trend[row.bucket] = (entry.trend[row.bucket] ?? 0) + row.events
    }
  }
  for (const row of userRows) {
    const entry = stats.get(row.issueId)
    if (entry !== undefined) {
      entry.users += row.users
      entry.periodEvents += row.periodEvents
      entry.periodUsers += row.periodUsers
    }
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
  if (errorIds.length > 0) {
    yield* collectSourceStats(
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
  }
  if (performanceIds.length > 0) {
    yield* collectSourceStats(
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
  }
  return stats
}, atDatabase)
