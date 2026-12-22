import { Db, atDatabase, msCursorEpoch, msTruncated, slicePage, toDate } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { and, desc, eq, sql } from "drizzle-orm"
import { Effect, Option } from "effect"

import { requireValidSearchDiagnostics } from "../../../search/expression.ts"
import { issueSearchEnvironments, parseIssueSearch } from "../../../search/parse.ts"
import { issueProjection } from "../../codecs.ts"
import type { EventTable } from "../../event-table.ts"
import type { ListOptions } from "../../service.ts"
import { issues } from "../../tables.ts"
import { issueStats, latestOccurrences, resolveWindow, withIssueStats } from "../stats.ts"
import { issueConditions } from "./conditions.ts"
import { listMetrics } from "./metrics.ts"

export const listIssues = Effect.fn("IssueStore.list")(function* (
  events: EventTable,
  projectId: ProjectId,
  options: ListOptions,
) {
  const db = yield* Db
  const sort = Option.getOrUndefined(options.sort)
  const search = parseIssueSearch(options.search)
  yield* requireValidSearchDiagnostics(search.diagnostics)
  const parsed = search.parsed
  const window = yield* resolveWindow(options, true)
  const startDate = toDate(window.start)
  const referenceDate = toDate(window.end)
  const searchEnvironments = issueSearchEnvironments(parsed.expression)
  const envScope =
    searchEnvironments.length > 0
      ? searchEnvironments
      : Option.getOrElse(options.environments, () => [])
  const metrics = listMetrics({
    db,
    events,
    environmentScope: envScope,
    startDate,
    referenceDate,
    previousStart: toDate(window.start - (window.end - window.start)),
  })
  const sortMetric =
    sort === "events"
      ? metrics.currentEvents
      : sort === "users"
        ? metrics.usersInPeriod
        : sort === "trends"
          ? metrics.trendGrowth
          : undefined
  const sortTimestamp = sort === "age" ? issues.firstSeen : issues.lastSeen
  const cursorTimestamp = sortMetric !== undefined ? issues.lastSeen : sortTimestamp
  const conditions = issueConditions({
    db,
    events,
    options,
    parsed,
    metrics,
    environmentScope: envScope,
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
      cursorAt: msCursorEpoch(cursorTimestamp),
    })
    .from(issues)
    .where(and(eq(issues.projectId, projectId), ...conditions))
    .orderBy(
      ...(sortMetric !== undefined
        ? [desc(sortMetric), desc(msTruncated(issues.lastSeen)), desc(issues.id)]
        : [desc(msTruncated(sortTimestamp)), desc(issues.id)]),
    )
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
          events,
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
