import { events } from "@watchpost/eventstore/db"
import type { Queryable } from "@watchpost/postgres"
import { and, count, countDistinct, eq, exists, gte, inArray, lt, sql, type SQL } from "drizzle-orm"

import { issueOccurrences, issues } from "../schema.ts"

export const eventMatch = (db: Queryable, condition: SQL | undefined) =>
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

const scope = (
  source: typeof events | typeof issueOccurrences,
  environments: readonly string[],
  period: readonly [start: Date, end: Date] | undefined,
) =>
  and(
    period === undefined
      ? undefined
      : and(gte(source.timestamp, period[0]), lt(source.timestamp, period[1])),
    environments.length > 0 ? inArray(source.environment, environments) : undefined,
  )

export const listMetrics = ({
  db,
  environmentScope,
  startDate,
  referenceDate,
  previousStart,
  filterByTime,
}: {
  readonly db: Queryable
  readonly environmentScope: readonly string[]
  readonly startDate: Date
  readonly referenceDate: Date
  readonly previousStart: Date
  readonly filterByTime: boolean
}) => {
  const eventScope = and(eq(events.issueId, issues.id), eq(events.projectId, issues.projectId))
  const occurrenceScope = and(
    eq(issueOccurrences.issueId, issues.id),
    eq(issueOccurrences.projectId, issues.projectId),
  )
  const current = [startDate, referenceDate] as const
  const previous = [previousStart, startDate] as const
  const currentWindow = scope(events, environmentScope, current)
  const currentOccurrenceWindow = scope(issueOccurrences, environmentScope, current)
  const matchesScope = (environments: readonly string[]) => {
    const period = filterByTime ? current : undefined
    const event = eventMatch(db, scope(events, environments, period))
    const occurrence = occurrenceMatch(db, scope(issueOccurrences, environments, period))
    return sql`(${exists(event)} or ${exists(occurrence)})`
  }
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
    scope(events, environmentScope, previous),
    count(),
    scope(issueOccurrences, environmentScope, previous),
  )
  return {
    currentWindow,
    currentOccurrenceWindow,
    matchesScope,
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
