import { type Queryable, toDate, whenSome } from "@watchpost/postgres"
import {
  and,
  eq,
  exists,
  inArray,
  isNotNull,
  isNull,
  lt,
  max,
  notExists,
  notInArray,
  sql,
  type SQL,
  type SQLWrapper,
} from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import type { ParsedIssueSearch } from "../../../search/parse.ts"
import type { EventTable } from "../../event-table.ts"
import type { ListOptions } from "../../service.ts"
import { groupReleases, issueActivities, issues } from "../../tables.ts"
import { eventMatch, type IssueMetrics } from "./metrics.ts"

const ESCALATION_MIN_EVENTS = 5
const ESCALATION_GROWTH_FACTOR = 2

const whenNonEmpty = <A>(values: readonly A[], fn: (items: readonly A[]) => SQL): SQL | undefined =>
  values.length > 0 ? fn(values) : undefined

const triState = (require: boolean, exclude: boolean, condition: SQL) => [
  require ? condition : undefined,
  exclude ? sql`not (${condition})` : undefined,
]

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
  readonly parsed: ParsedIssueSearch
  readonly metrics: IssueMetrics
  readonly environmentScope: readonly string[]
  readonly startDate: Date
  readonly referenceDate: Date
  readonly sortMetric: SQL | undefined
  readonly sortTimestamp: SQLWrapper
}): readonly (SQL | undefined)[] => {
  const haystack = sql`lower(${issues.title} || ' ' || ${issues.id}::text || ' ' || coalesce(${issues.location}::text, ''))`
  const envExists = (values: readonly string[]) =>
    exists(eventMatch(db, events, inArray(events.environment, values)))
  const escalating = sql`${issues.status} = 'unresolved' and ${issues.firstSeen} < ${startDate} and ${metrics.currentEvents} >= ${ESCALATION_MIN_EVENTS} and ${metrics.currentEvents} > ${metrics.previousEvents} * ${ESCALATION_GROWTH_FACTOR}`
  const activities = alias(issueActivities, "activities")
  const resolvedAt = db
    .select({ value: max(activities.createdAt) })
    .from(activities)
    .where(
      and(
        eq(activities.issueId, issues.id),
        eq(activities.projectId, issues.projectId),
        eq(activities.status, "resolved"),
        lt(activities.createdAt, referenceDate),
      ),
    )
  const regressed = exists(
    eventMatch(db, events, and(metrics.currentWindow, sql`${events.timestamp} > (${resolvedAt})`)),
  )
  const ongoing = sql`${issues.status} = 'unresolved' and ${issues.firstSeen} < ${startDate} and not (${escalating}) and not (${regressed})`
  const fresh = sql`${issues.firstSeen} >= ${startDate} and ${issues.firstSeen} < ${referenceDate}`

  return [
    whenNonEmpty(parsed.statuses, (statuses) => inArray(issues.status, statuses)) ??
      whenSome(options.status, (status) => eq(issues.status, status)),
    whenNonEmpty(parsed.excludedStatuses, (statuses) => notInArray(issues.status, [...statuses])),
    whenNonEmpty(parsed.levels, (levels) => inArray(issues.level, levels)) ??
      whenSome(options.level, (level) => eq(issues.level, level)),
    ...parsed.excludedLevels.map((level) => sql`${issues.level} is distinct from ${level}`),
    whenNonEmpty(parsed.priorities, (priorities) => inArray(issues.priority, priorities)),
    whenNonEmpty(parsed.excludedPriorities, (priorities) =>
      notInArray(issues.priority, [...priorities]),
    ),
    whenNonEmpty(parsed.environments, envExists) ?? whenNonEmpty(environmentScope, envExists),
    ...parsed.excludedEnvironments.map((env) =>
      notExists(eventMatch(db, events, eq(events.environment, env))),
    ),
    whenSome(options.releaseId, (releaseId) =>
      exists(
        db
          .select({ value: sql`1` })
          .from(groupReleases)
          .where(and(eq(groupReleases.issueId, issues.id), eq(groupReleases.releaseId, releaseId))),
      ),
    ),
    whenNonEmpty(parsed.assigneeIds, (ids) => inArray(issues.assigneeId, ids)),
    ...parsed.excludedAssigneeIds.map((id) => sql`${issues.assigneeId} is distinct from ${id}`),
    parsed.requireAssigned ? isNotNull(issues.assigneeId) : undefined,
    parsed.requireUnassigned ? isNull(issues.assigneeId) : undefined,
    whenSome(options.start, (start) => sql`${issues.lastSeen} >= ${toDate(start)}`),
    whenSome(options.end, () => metrics.inWindow),
    ...triState(parsed.requireNew, parsed.excludeNew, fresh),
    ...triState(parsed.requireEscalating, parsed.excludeEscalating, escalating),
    ...triState(parsed.requireRegressed, parsed.excludeRegressed, regressed),
    ...triState(parsed.requireOngoing, parsed.excludeOngoing, ongoing),
    ...parsed.texts.map((text) => sql`strpos(${haystack}, lower(${text})) > 0`),
    ...parsed.excludedTexts.map((text) => sql`strpos(${haystack}, lower(${text})) = 0`),
    whenSome(options.cursor, (cursor) =>
      sortMetric !== undefined
        ? sql`(${sortMetric}, ${issues.lastSeen}, ${issues.id}) < (${cursor.count ?? 0}, ${new Date(cursor.timestamp)}, ${cursor.id}::uuid)`
        : sql`(${sortTimestamp}, ${issues.id}) < (${new Date(cursor.timestamp)}, ${cursor.id}::uuid)`,
    ),
  ]
}
