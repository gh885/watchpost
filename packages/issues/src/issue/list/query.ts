import { Db, atDatabase, msCursorEpoch, msOrderDesc, slicePage, toDate } from "@watchpost/postgres"
import { searchParseError } from "@watchpost/search"
import type { ProjectId } from "@watchpost/wire"
import { and, desc, eq, sql } from "drizzle-orm"
import { Effect, Option, Result } from "effect"

import { issueProjection } from "../codecs.ts"
import type { ListOptions } from "../issue-store.ts"
import { issues } from "../schema.ts"
import { issueSearchEnvironments, parseIssueSearch } from "../search/parse.ts"
import { issueStats, latestOccurrences, resolveWindow, withIssueStats } from "../stats.ts"
import { issueConditions } from "./conditions.ts"
import { listMetrics } from "./metrics.ts"

export const listIssues = Effect.fn("IssueStore.list")(function* (
  projectId: ProjectId,
  options: ListOptions,
) {
  const db = yield* Db
  const sort = Option.getOrElse(options.sort, () => "lastSeen" as const)
  const search = parseIssueSearch(options.search)
  if (Result.isFailure(search)) return yield* searchParseError(search.failure)
  const parsed = search.success
  const window = yield* resolveWindow(options, true)
  const startDate = toDate(window.start)
  const referenceDate = toDate(window.end)
  const searchEnvironments = issueSearchEnvironments(parsed.expression)
  const hasEnvironmentSearch = searchEnvironments.length > 0
  const envScope = hasEnvironmentSearch ? searchEnvironments : options.environments
  const metrics = listMetrics({
    db,
    environmentScope: envScope,
    startDate,
    referenceDate,
    previousStart: toDate(window.start - (window.end - window.start)),
    filterByTime: Option.isSome(options.start) || Option.isSome(options.end),
  })
  const sortMetric = {
    events: metrics.currentEvents,
    users: metrics.usersInPeriod,
    trends: metrics.trendGrowth,
    age: undefined,
    lastSeen: undefined,
  }[sort]
  const sortTimestamp = sort === "age" ? issues.firstSeen : issues.lastSeen
  const order = [...msOrderDesc(sortTimestamp, issues.id)]
  if (sortMetric !== undefined) order.unshift(desc(sortMetric))
  const conditions = issueConditions({
    db,
    options,
    parsed,
    metrics,
    hasEnvironmentSearch,
    startDate,
    referenceDate,
    sortMetric,
    sortTimestamp,
  })
  const rows = yield* db
    .select({
      issue: issueProjection,
      sortCount:
        sortMetric !== undefined ? sql<number>`${sortMetric}`.mapWith(Number) : sql<number>`0`,
      cursorAt: msCursorEpoch(sortTimestamp),
    })
    .from(issues)
    .where(and(eq(issues.projectId, projectId), ...conditions))
    .orderBy(...order)
    .limit(options.limit + 1)
    .pipe(atDatabase)
  const page = slicePage(rows, options.limit, (r) =>
    sortMetric !== undefined
      ? { timestamp: r.cursorAt, id: r.issue.id, count: r.sortCount }
      : { timestamp: r.cursorAt, id: r.issue.id },
  )
  const stats =
    page.items.length === 0
      ? undefined
      : yield* issueStats(
          db,
          projectId,
          page.items.map((r) => ({ id: r.issue.id, category: r.issue.issue_category })),
          Option.getOrElse(options.trend, () => "auto" as const),
          window,
          envScope,
        )
  const perfIds = page.items
    .filter((r) => r.issue.issue_category === "performance")
    .map((r) => r.issue.id)
  const evidence =
    perfIds.length === 0 ? undefined : yield* latestOccurrences(db, projectId, perfIds)
  return {
    items: yield* Effect.forEach(
      page.items,
      (r) => withIssueStats(r.issue, stats?.get(r.issue.id), evidence?.get(r.issue.id)),
      { concurrency: 1 },
    ),
    nextCursor: page.nextCursor,
  }
})
