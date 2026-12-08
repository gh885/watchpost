import { eq, inArray, isNotNull, isNull, sql, type SQL, type SQLWrapper } from "drizzle-orm"
import { Option } from "effect"
import type { ListOptions } from "../issue-store.ts"
import type { ParsedIssueSearch } from "../search.ts"
import { envExists, toSeconds, valueList, type IssueMetrics } from "./list-metrics.ts"
import { issues } from "./schema.ts"

const ESCALATION_MIN_EVENTS = 5
const ESCALATION_GROWTH_FACTOR = 2

export const issueConditions = (input: {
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
}): readonly (SQL | undefined)[] => {
  const { options, parsed, metrics, environmentScope } = input
  const { eventScope, eventEnvironment, currentEvents, previousEvents } = metrics
  const startDate = input.startDate
  const referenceDate = input.referenceDate
  const cursor = options.cursor
  const escalatingCondition = sql`${issues.status} = 'unresolved' and ${issues.firstSeen} < ${startDate} and ${currentEvents} >= ${ESCALATION_MIN_EVENTS} and ${currentEvents} > ${previousEvents} * ${ESCALATION_GROWTH_FACTOR}`
  const regressedCondition = sql`exists (select 1 from events e where ${eventScope} and e."timestamp" >= ${startDate} and e."timestamp" < ${referenceDate} ${eventEnvironment} and e."timestamp" > (select max(a.created_at) from issue_activities a where a.issue_id = ${issues.id} and a.project_id = ${issues.projectId} and a.status = 'resolved' and a.created_at < ${referenceDate}))`
  const ongoingCondition = sql`${issues.status} = 'unresolved' and ${issues.firstSeen} < ${startDate} and not (${escalatingCondition}) and not (${regressedCondition})`

  return [
    parsed.statuses.length > 0
      ? inArray(issues.status, parsed.statuses)
      : Option.match(options.status, {
          onNone: () => undefined,
          onSome: (status) => eq(issues.status, status),
        }),
    parsed.excludedStatuses.length > 0
      ? sql`${issues.status} not in (${valueList(parsed.excludedStatuses)})`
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
      ? sql`${issues.priority} not in (${valueList(parsed.excludedPriorities)})`
      : undefined,
    parsed.environments.length > 0
      ? envExists(parsed.environments)
      : environmentScope.length > 0
        ? envExists(environmentScope)
        : undefined,
    ...parsed.excludedEnvironments.map(
      (environment) =>
        sql`not exists (select 1 from events e where e.issue_id = ${issues.id} and e.project_id = ${issues.projectId} and e.environment = ${environment})`,
    ),
    parsed.assigneeIds.length > 0 ? inArray(issues.assigneeId, parsed.assigneeIds) : undefined,
    ...parsed.excludedAssigneeIds.map((id) => sql`${issues.assigneeId} is distinct from ${id}`),
    parsed.requireAssigned ? isNotNull(issues.assigneeId) : undefined,
    parsed.requireUnassigned ? isNull(issues.assigneeId) : undefined,
    Option.match(options.start, {
      onNone: () => undefined,
      onSome: (start) => sql`${issues.lastSeen} >= ${toSeconds(start)}`,
    }),
    Option.match(options.end, {
      onNone: () => undefined,
      onSome: () =>
        sql`exists (select 1 from events e where ${eventScope} and e."timestamp" >= ${startDate} and e."timestamp" < ${referenceDate} ${eventEnvironment})`,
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
          ? sql`(${input.sortMetric}, ${issues.lastSeen}, ${issues.id}) < (${Option.getOrElse(Option.fromUndefinedOr(cursorValue.count), () => 0)}, ${new Date(cursorValue.timestamp)}, ${cursorValue.id}::uuid)`
          : sql`(${input.sortTimestamp}, ${issues.id}) < (${new Date(cursorValue.timestamp)}, ${cursorValue.id}::uuid)`,
    }),
  ]
}
