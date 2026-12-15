import { toDate, type Queryable } from "@watchpost/postgres"
import {
  and,
  eq,
  exists,
  inArray,
  lt,
  max,
  notExists,
  notInArray,
  isNotNull,
  isNull,
  sql,
  type SQL,
  type SQLWrapper,
} from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { Option } from "effect"

import type { ParsedIssueSearch } from "../../../search/parse.ts"
import type { EventTable } from "../../event-table.ts"
import type { ListOptions } from "../../service.ts"
import { groupReleases, issueActivities, issues } from "../../tables.ts"
import { eventMatch, type IssueMetrics } from "./metrics.ts"

const ESCALATION_MIN_EVENTS = 5
const ESCALATION_GROWTH_FACTOR = 2

export const issueConditions = (
  db: Queryable,
  events: EventTable,
  input: {
    readonly options: ListOptions
    readonly parsed: ParsedIssueSearch
    readonly metrics: IssueMetrics
    readonly environmentScope: readonly string[]
    readonly startDate: Date
    readonly referenceDate: Date
    readonly haystack: SQLWrapper
    readonly sortMetric: SQL | undefined
    readonly sortTimestamp: SQLWrapper
    readonly byMetric: boolean
  },
): readonly (SQL | undefined)[] => {
  const { options, parsed, metrics, environmentScope } = input
  const { currentWindow, currentEvents, previousEvents } = metrics
  const envExists = (values: readonly string[]) =>
    exists(eventMatch(db, events, inArray(events.environment, values)))
  const startDate = input.startDate
  const referenceDate = input.referenceDate
  const cursor = options.cursor
  const escalatingCondition = sql`${issues.status} = 'unresolved' and ${issues.firstSeen} < ${startDate} and ${currentEvents} >= ${ESCALATION_MIN_EVENTS} and ${currentEvents} > ${previousEvents} * ${ESCALATION_GROWTH_FACTOR}`
  const activity = alias(issueActivities, "a")
  const resolvedAt = db
    .select({ value: max(activity.createdAt) })
    .from(activity)
    .where(
      and(
        eq(activity.issueId, issues.id),
        eq(activity.projectId, issues.projectId),
        eq(activity.status, "resolved"),
        lt(activity.createdAt, referenceDate),
      ),
    )
  const regressedCondition = exists(
    eventMatch(db, events, and(currentWindow, sql`${events.timestamp} > (${resolvedAt})`)),
  )
  const ongoingCondition = sql`${issues.status} = 'unresolved' and ${issues.firstSeen} < ${startDate} and not (${escalatingCondition}) and not (${regressedCondition})`

  return [
    parsed.statuses.length > 0
      ? inArray(issues.status, parsed.statuses)
      : Option.match(options.status, {
          onNone: () => undefined,
          onSome: (status) => eq(issues.status, status),
        }),
    parsed.excludedStatuses.length > 0
      ? notInArray(issues.status, [...parsed.excludedStatuses])
      : undefined,
    parsed.levels.length > 0
      ? inArray(issues.level, parsed.levels)
      : Option.match(options.level, {
          onNone: () => undefined,
          onSome: (level) => eq(issues.level, level),
        }),
    ...parsed.excludedLevels.map((level) => sql`${issues.level} is distinct from ${level}`),
    parsed.priorities.length > 0 ? inArray(issues.priority, parsed.priorities) : undefined,
    parsed.excludedPriorities.length > 0
      ? notInArray(issues.priority, [...parsed.excludedPriorities])
      : undefined,
    parsed.environments.length > 0
      ? envExists(parsed.environments)
      : environmentScope.length > 0
        ? envExists(environmentScope)
        : undefined,
    ...parsed.excludedEnvironments.map((environment) =>
      notExists(eventMatch(db, events, eq(events.environment, environment))),
    ),
    Option.match(options.releaseId, {
      onNone: () => undefined,
      onSome: (releaseId) =>
        exists(
          db
            .select({ value: sql`1` })
            .from(groupReleases)
            .where(
              and(eq(groupReleases.issueId, issues.id), eq(groupReleases.releaseId, releaseId)),
            ),
        ),
    }),
    parsed.assigneeIds.length > 0 ? inArray(issues.assigneeId, parsed.assigneeIds) : undefined,
    ...parsed.excludedAssigneeIds.map((id) => sql`${issues.assigneeId} is distinct from ${id}`),
    parsed.requireAssigned ? isNotNull(issues.assigneeId) : undefined,
    parsed.requireUnassigned ? isNull(issues.assigneeId) : undefined,
    Option.match(options.start, {
      onNone: () => undefined,
      onSome: (start) => sql`${issues.lastSeen} >= ${toDate(start)}`,
    }),
    Option.match(options.end, {
      onNone: () => undefined,
      onSome: () => metrics.inWindow,
    }),
    parsed.requireNew
      ? sql`${issues.firstSeen} >= ${startDate} and ${issues.firstSeen} < ${referenceDate}`
      : undefined,
    parsed.excludeNew
      ? sql`not (${issues.firstSeen} >= ${startDate} and ${issues.firstSeen} < ${referenceDate})`
      : undefined,
    parsed.requireEscalating ? escalatingCondition : undefined,
    parsed.excludeEscalating ? sql`not (${escalatingCondition})` : undefined,
    parsed.requireRegressed ? regressedCondition : undefined,
    parsed.excludeRegressed ? sql`not (${regressedCondition})` : undefined,
    parsed.requireOngoing ? ongoingCondition : undefined,
    parsed.excludeOngoing ? sql`not (${ongoingCondition})` : undefined,
    ...parsed.texts.map((text) => sql`strpos(${input.haystack}, lower(${text})) > 0`),
    ...parsed.excludedTexts.map((text) => sql`strpos(${input.haystack}, lower(${text})) = 0`),
    Option.match(cursor, {
      onNone: () => undefined,
      onSome: (cursorValue) =>
        input.byMetric
          ? sql`(${input.sortMetric}, ${issues.lastSeen}, ${issues.id}) < (${cursorValue.count ?? 0}, ${new Date(cursorValue.timestamp)}, ${cursorValue.id}::uuid)`
          : sql`(${input.sortTimestamp}, ${issues.id}) < (${new Date(cursorValue.timestamp)}, ${cursorValue.id}::uuid)`,
    }),
  ]
}
