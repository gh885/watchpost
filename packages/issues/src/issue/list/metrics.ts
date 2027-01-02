import { events } from "@watchpost/eventstore/db"
import type { Queryable } from "@watchpost/postgres"
import { and, count, countDistinct, eq, exists, gte, lt, sql, type SQL } from "drizzle-orm"

import type { FactScope, FactSource } from "../fact-scope.ts"
import { issueOccurrences, issues } from "../schema.ts"

const users = (source: FactSource) => countDistinct(source.userKey)

const issueLink = (source: FactSource) =>
  and(eq(source.issueId, issues.id), eq(source.projectId, issues.projectId))

export const matchesFacts = (db: Queryable, filter: FactScope) => {
  const match = (source: FactSource) =>
    exists(
      db
        .select({ one: sql`1` })
        .from(source)
        .where(and(issueLink(source), filter(source))),
    )
  return sql`((${issues.issueCategory} = 'performance' and ${match(issueOccurrences)}) or (${issues.issueCategory} <> 'performance' and ${match(events)}))`
}

export const listMetrics = (db: Queryable, scope: FactScope, start: Date, end: Date) => {
  const window =
    (from: Date, to: Date): FactScope =>
    (source) =>
      and(scope(source), gte(source.timestamp, from), lt(source.timestamp, to))
  const current = window(start, end)
  const previous = window(new Date(start.getTime() * 2 - end.getTime()), start)
  const metric = (filter: FactScope, aggregate: (source: FactSource) => SQL<number>) => {
    const value = (source: FactSource) =>
      db
        .select({ value: aggregate(source) })
        .from(source)
        .where(and(issueLink(source), filter(source)))
    return sql<number>`case when ${issues.issueCategory} = 'performance' then (${value(issueOccurrences)}) else (${value(events)}) end`.mapWith(
      Number,
    )
  }
  const currentEvents = metric(current, () => count())
  const previousEvents = metric(previous, () => count())
  return {
    current,
    currentEvents,
    previousEvents,
    users: metric(scope, users),
    usersInPeriod: metric(current, users),
    trendGrowth: sql<number>`greatest(0, ${currentEvents} - ${previousEvents})`.mapWith(Number),
  }
}

export type IssueMetrics = ReturnType<typeof listMetrics>
