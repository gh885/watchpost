import {
  compileSearchExpression,
  msCursorBefore,
  msTruncated,
  type Queryable,
  toDate,
  whenSome,
} from "@watchpost/postgres"
import { and, eq, exists, inArray, sql, type SQL, type SQLWrapper } from "drizzle-orm"

import { issueSearchEnvironments, type IssueSearchNode } from "../../../search/parse.ts"
import type { EventTable } from "../../event-table.ts"
import type { ListOptions } from "../../service.ts"
import { groupReleases, issueOccurrences, issues } from "../../tables.ts"
import { buildFlags } from "./insights.ts"
import { eventMatch, occurrenceMatch, type IssueMetrics } from "./metrics.ts"
import { buildCondition, type ConditionContext } from "./search-conditions.ts"

const whenNonEmpty = <A>(values: readonly A[], fn: (items: readonly A[]) => SQL): SQL | undefined =>
  values.length > 0 ? fn(values) : undefined

export const issueConditions = ({
  db,
  events,
  options,
  parsed,
  metrics,
  environmentScope,
  startDate,
  referenceDate,
  sortMetric,
  sortTimestamp,
}: {
  readonly db: Queryable
  readonly events: EventTable
  readonly options: ListOptions
  readonly parsed: { readonly expression: IssueSearchNode | null }
  readonly metrics: IssueMetrics
  readonly environmentScope: readonly string[]
  readonly startDate: Date
  readonly referenceDate: Date
  readonly sortMetric: SQL | undefined
  readonly sortTimestamp: SQLWrapper
}): readonly (SQL | undefined)[] => {
  const haystack = sql`lower(${issues.title} || ' ' || ${issues.id}::text || ' ' || coalesce(${issues.location}::text, ''))`
  const envExists = (values: readonly string[]) =>
    sql`(${exists(eventMatch(db, events, inArray(events.environment, [...values])))} or ${exists(
      occurrenceMatch(db, inArray(issueOccurrences.environment, [...values])),
    )})`
  const flags = buildFlags({ db, events, metrics, startDate, referenceDate })
  const context: ConditionContext = {
    db,
    events,
    metrics,
    startDate,
    referenceDate,
    haystack,
    flags,
  }
  const searchEnvironments = issueSearchEnvironments(parsed.expression)
  return [
    whenSome(options.status, (status) => eq(issues.status, status)),
    whenSome(options.level, (level) => eq(issues.level, level)),
    searchEnvironments.length === 0 ? whenNonEmpty(environmentScope, envExists) : undefined,
    whenSome(options.releaseId, (releaseId) =>
      exists(
        db
          .select({ value: sql`1` })
          .from(groupReleases)
          .where(and(eq(groupReleases.issueId, issues.id), eq(groupReleases.releaseId, releaseId))),
      ),
    ),
    whenSome(options.start, (start) => sql`${issues.lastSeen} >= ${toDate(start)}`),
    whenSome(options.end, () => metrics.inWindow),
    parsed.expression === null
      ? undefined
      : compileSearchExpression(parsed.expression, (condition) =>
          buildCondition(context, condition),
        ),
    whenSome(options.cursor, (cursor) =>
      sortMetric !== undefined
        ? sql`(${sortMetric}, ${msTruncated(issues.lastSeen)}, ${issues.id}) < (${cursor.count ?? 0}, ${new Date(cursor.timestamp)}, ${cursor.id}::uuid)`
        : msCursorBefore(sortTimestamp, issues.id, cursor.timestamp, cursor.id),
    ),
  ]
}
