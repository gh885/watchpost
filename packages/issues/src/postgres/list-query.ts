import type { ProjectId } from "@watchpost/projects/model"
import type { Queryable } from "@watchpost/postgres"
import { and, desc, eq, sql } from "drizzle-orm"
import { DateTime, Effect, Option } from "effect"
import { IssueError, type ListOptions } from "../issue-store.ts"
import { parseIssueSearch } from "../search.ts"
import { issueConditions } from "./list-conditions.ts"
import { issueStats, listMetrics, toSeconds } from "./list-metrics.ts"
import { decodeIssue, issues } from "./schema.ts"

const DEFAULT_SEARCH_WINDOW_SECONDS = 14 * 86400

const toUnavailable = (cause: unknown): IssueError => new IssueError({ code: "Unavailable", cause })

export const listIssues = Effect.fn("issues.list")(function* (
  db: Queryable,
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
  const startDate = toSeconds(startSeconds)
  const referenceDate = toSeconds(referenceSeconds)
  const previousStart = toSeconds(startSeconds - (referenceSeconds - startSeconds))
  const environmentScope =
    parsed.environments.length > 0
      ? parsed.environments
      : Option.getOrElse(options.environments, () => [])
  const metrics = listMetrics({
    projectId,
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
  const conditions = issueConditions({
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
      sortCount: byMetric ? sql<number>`${sortMetric}` : sql<number>`0`,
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
  const last = selected.at(-1)
  return {
    items,
    nextCursor:
      rows.length > options.limit && last !== undefined
        ? Option.some(
            byMetric
              ? {
                  timestamp: last.lastSeen.getTime(),
                  id: last.id,
                  count: rows[options.limit - 1]?.sortCount ?? 0,
                }
              : {
                  timestamp: (sort === "age" ? last.firstSeen : last.lastSeen).getTime(),
                  id: last.id,
                },
          )
        : Option.none(),
  }
})
