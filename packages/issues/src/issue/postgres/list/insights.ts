import type { Queryable } from "@watchpost/postgres"
import { and, eq, exists, lt, max, sql } from "drizzle-orm"

import { issueActionLog } from "../../../action-log/tables.ts"
import type { EventTable } from "../../event-table.ts"
import { issueOccurrences, issues } from "../../tables.ts"
import { eventMatch, occurrenceMatch, type IssueMetrics } from "./metrics.ts"

const ESCALATION_MIN_EVENTS = 5
const ESCALATION_GROWTH_FACTOR = 2

export const buildFlags = ({
  db,
  events,
  metrics,
  startDate,
  referenceDate,
}: {
  readonly db: Queryable
  readonly events: EventTable
  readonly metrics: IssueMetrics
  readonly startDate: Date
  readonly referenceDate: Date
}) => {
  const escalating = sql`${issues.status} = 'unresolved' and ${issues.firstSeen} < ${startDate} and ${metrics.currentEvents} >= ${ESCALATION_MIN_EVENTS} and ${metrics.currentEvents} > ${metrics.previousEvents} * ${ESCALATION_GROWTH_FACTOR}`
  const resolvedAt = db
    .select({ value: max(issueActionLog.occurredAt) })
    .from(issueActionLog)
    .where(
      and(
        eq(issueActionLog.issueId, issues.id),
        eq(issueActionLog.projectId, issues.projectId),
        eq(issueActionLog.type, "status_changed"),
        sql`${issueActionLog.data} ->> 'status' = ${"resolved"}`,
        lt(issueActionLog.occurredAt, referenceDate),
      ),
    )
  const regressed = sql`(${exists(
    eventMatch(db, events, and(metrics.currentWindow, sql`${events.timestamp} > (${resolvedAt})`)),
  )} or ${exists(
    occurrenceMatch(
      db,
      and(metrics.currentOccurrenceWindow, sql`${issueOccurrences.timestamp} > (${resolvedAt})`),
    ),
  )})`
  const ongoing = sql`${issues.status} = 'unresolved' and ${issues.firstSeen} < ${startDate} and not (${escalating}) and not (${regressed})`
  const fresh = sql`${issues.firstSeen} >= ${startDate} and ${issues.firstSeen} < ${referenceDate}`
  return { fresh, escalating, regressed, ongoing }
}

export type IssueInsightFlags = ReturnType<typeof buildFlags>
