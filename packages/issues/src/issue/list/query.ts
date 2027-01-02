import { InvalidError } from "@watchpost/failure"
import {
  Db,
  atDatabase,
  msCursorBefore,
  msCursorEpoch,
  msOrderDesc,
  msTruncated,
  readSnapshot,
  slicePage,
  toDate,
  whenSome,
} from "@watchpost/postgres"
import { searchParseError } from "@watchpost/search"
import type { ProjectId } from "@watchpost/wire"
import { and, desc, eq, sql } from "drizzle-orm"
import { Effect, Option, Result } from "effect"

import { issueProjection } from "../codecs.ts"
import type { ListOptions } from "../issue-store.ts"
import type { IssueListCursor } from "../model.ts"
import { issues } from "../schema.ts"
import { parseIssueSearch } from "../search/parse.ts"
import { issueStats, latestOccurrences, resolveWindow, withIssueStats } from "../stats.ts"
import { issueConditions } from "./conditions.ts"

const listWindow = Effect.fnUntraced(function* (options: ListOptions) {
  const sort = Option.getOrElse(options.sort, () => "lastSeen" as const)
  const filterByTime = Option.isSome(options.start) || Option.isSome(options.end)
  if (Option.isNone(options.cursor)) {
    const { start, end } = yield* resolveWindow(options, true)
    return { start, end, filterByTime, sort }
  }
  const cursor = options.cursor.value
  if (
    cursor.sort !== sort ||
    cursor.start > cursor.end ||
    (filterByTime && !cursor.filterByTime) ||
    Option.exists(options.start, (start) => start !== cursor.start) ||
    Option.exists(options.end, (end) => end !== cursor.end)
  ) {
    return yield* new InvalidError({ detail: "问题列表游标与排序或时间范围不匹配" })
  }
  return { start: cursor.start, end: cursor.end, filterByTime: cursor.filterByTime, sort }
})

export const listIssues = Effect.fn("IssueStore.list")(function* (
  projectId: ProjectId,
  options: ListOptions,
) {
  const db = yield* Db
  const search = parseIssueSearch(options.search)
  if (Result.isFailure(search)) return yield* searchParseError(search.failure)
  const window = yield* listWindow(options)
  const { sort } = window
  const { conditions, metrics, scope } = issueConditions(
    db,
    options,
    search.success.expression,
    toDate(window.start),
    toDate(window.end),
    window.filterByTime,
  )
  const metric = {
    events: metrics.currentEvents,
    users: metrics.usersInPeriod,
    trends: metrics.trendGrowth,
  }
  const sortTimestamp = sort === "age" ? issues.firstSeen : issues.lastSeen
  const sortMetric = sort === "age" || sort === "lastSeen" ? undefined : metric[sort]
  const order = [...msOrderDesc(sortTimestamp, issues.id)]
  if (sortMetric !== undefined) order.unshift(desc(sortMetric))
  const before = whenSome(options.cursor, (cursor) =>
    "count" in cursor
      ? sql`(${metric[cursor.sort]}, ${msTruncated(sortTimestamp)}, ${issues.id}) < (${cursor.count}, ${new Date(cursor.timestamp)}, ${cursor.id}::uuid)`
      : msCursorBefore(sortTimestamp, issues.id, cursor.timestamp, cursor.id),
  )
  const rows = yield* db
    .select({
      issue: issueProjection,
      sortCount: sortMetric ?? sql<number>`0`,
      cursorAt: msCursorEpoch(sortTimestamp),
    })
    .from(issues)
    .where(and(eq(issues.projectId, projectId), ...conditions, before))
    .orderBy(...order)
    .limit(options.limit + 1)
    .pipe(atDatabase)
  const page = slicePage(rows, options.limit, (r): IssueListCursor => {
    const position = { ...window, timestamp: r.cursorAt, id: r.issue.id }
    return sort === "age" || sort === "lastSeen"
      ? { ...position, sort }
      : { ...position, sort, count: r.sortCount }
  })
  const stats =
    page.items.length === 0
      ? undefined
      : yield* issueStats(
          db,
          projectId,
          page.items.map((r) => ({ id: r.issue.id, category: r.issue.issue_category })),
          Option.getOrElse(options.trend, () => "auto" as const),
          window,
          scope,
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
}, readSnapshot)
