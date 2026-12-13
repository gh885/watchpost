import { UnavailableError, withCause } from "@watchpost/model"
import type { ProjectId } from "@watchpost/projects/model"
import { toDate, type Queryable } from "@watchpost/postgres"
import { and, desc, eq, sql } from "drizzle-orm"
import { DateTime, Effect, Option } from "effect"
import { type IssueError, type ListOptions } from "../issue-store.ts"
import { parseIssueSearch } from "../search.ts"
import { issueConditions } from "./list-conditions.ts"
import { DEFAULT_SEARCH_WINDOW_SECONDS, issueStats, listMetrics } from "./list-metrics.ts"
import type { EventTable } from "./event-table.ts"
import { decodeIssue, issues } from "./schema.ts"

const toUnavailable = (cause: unknown): IssueError => withCause(new UnavailableError(), cause)

export const listIssues = Effect.fn("issues.list")(function* (
  db: Queryable,
  events: EventTable,
  projectId: ProjectId,
  options: ListOptions,
) {
  const sort = Option.getOrUndefined(options.sort)
  const parsed = parseIssueSearch(options.search)
  const haystack = sql`lower(${issues.title} || ' ' || ${issues.id}::text || ' ' || coalesce(${issues.location}::text, ''))`
  const now = yield* DateTime.now
  const referenceSeconds = Option.getOrElse(options.end, () =>
    Math.floor(DateTime.toEpochMillis(now) / 1000),
  )
  const startSeconds = Option.getOrElse(
    options.start,
    () => referenceSeconds - DEFAULT_SEARCH_WINDOW_SECONDS,
  )
  const startDate = toDate(startSeconds)
  const referenceDate = toDate(referenceSeconds)
  const previousStart = toDate(startSeconds - (referenceSeconds - startSeconds))
  const environmentScope =
    parsed.environments.length > 0
      ? parsed.environments
      : Option.getOrElse(options.environments, () => [])
  const metrics = listMetrics(db, events, {
    environmentScope,
    startDate,
    referenceDate,
    previousStart,
  })
  const sortMetric =
    sort === "events"
      ? metrics.currentEvents
      : sort === "users"
        ? metrics.usersInPeriod
        : sort === "trends"
          ? metrics.trendGrowth
          : undefined
  const byMetric = sortMetric !== undefined
  const sortTimestamp = sort === "age" ? issues.firstSeen : issues.lastSeen
  const conditions = issueConditions(db, events, {
    options,
    parsed,
    metrics,
    environmentScope,
    startDate,
    referenceDate,
    haystack,
    sortMetric,
    sortTimestamp,
    byMetric,
  })
  const rows = yield* db
    .select({
      issue: issues,
      sortCount: byMetric ? sql<number>`${sortMetric}`.mapWith(Number) : sql<number>`0`,
    })
    .from(issues)
    .where(and(eq(issues.projectId, projectId), ...conditions))
    .orderBy(
      ...(byMetric
        ? [desc(sortMetric), desc(issues.lastSeen), desc(issues.id)]
        : [desc(sortTimestamp), desc(issues.id)]),
    )
    .limit(options.limit + 1)
    .pipe(Effect.mapError(toUnavailable))
  const selected = rows.slice(0, options.limit).map((row) => row.issue)
  const stats =
    selected.length === 0
      ? undefined
      : yield* issueStats(
          db,
          events,
          projectId,
          selected.map((row) => row.id),
          Option.getOrElse(options.trend, () => "auto" as const),
          { start: startSeconds, end: referenceSeconds },
          environmentScope,
        )
  const items = yield* Effect.forEach(
    selected,
    (row) =>
      decodeIssue({
        ...row,
        user_count: stats?.get(row.id)?.users,
        period_count: stats?.get(row.id)?.periodEvents,
        period_user_count: stats?.get(row.id)?.periodUsers,
        trend: stats?.get(row.id)?.trend,
        trend_start: stats?.get(row.id)?.trendStart,
        trend_interval: stats?.get(row.id)?.trendInterval,
      }),
    { concurrency: 1 },
  )
  const last = items.at(-1)
  return {
    items,
    nextCursor:
      rows.length > options.limit && last !== undefined
        ? Option.some(
            byMetric
              ? {
                  timestamp: last.last_seen * 1000,
                  id: last.id,
                  count: rows[options.limit - 1]?.sortCount ?? 0,
                }
              : {
                  timestamp: (sort === "age" ? last.first_seen : last.last_seen) * 1000,
                  id: last.id,
                },
          )
        : Option.none(),
  }
})
