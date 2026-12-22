import type { Queryable } from "@watchpost/postgres"
import { and, count, countDistinct, eq, exists, gte, inArray, lt, sql, type SQL } from "drizzle-orm"

import type { EventTable } from "../../event-table.ts"
import { issueOccurrences, issues } from "../../tables.ts"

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
