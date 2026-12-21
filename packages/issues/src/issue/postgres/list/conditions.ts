import {
  combineSql,
  compileSearchExpression,
  dateRangeSql,
  msCursorBefore,
  msTruncated,
  relativeDateSql,
  type Queryable,
  toDate,
  whenSome,
} from "@watchpost/postgres"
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
import type { AnyPgColumn } from "drizzle-orm/pg-core"

import { issueActionLog } from "../../../action-log/tables.ts"
import {
  issueSearchEnvironments,
  type IssueSearchComparisonOperator,
  type IssueSearchCondition,
  type IssueSearchNode,
} from "../../../search/parse.ts"
import { eventTagColumn, type EventTable } from "../../event-table.ts"
import type { ListOptions } from "../../service.ts"
import { groupReleases, issueOccurrences, issues } from "../../tables.ts"
import { eventMatch, occurrenceMatch, type IssueMetrics } from "./metrics.ts"

const ESCALATION_MIN_EVENTS = 5
const ESCALATION_GROWTH_FACTOR = 2

const whenNonEmpty = <A>(values: readonly A[], fn: (items: readonly A[]) => SQL): SQL | undefined =>
  values.length > 0 ? fn(values) : undefined

type ConditionContext = {
  readonly db: Queryable
  readonly events: EventTable
  readonly metrics: IssueMetrics
  readonly startDate: Date
  readonly referenceDate: Date
  readonly haystack: SQL
  readonly flags: ReturnType<typeof buildFlags>
}

const nullableNotIn = (column: SQLWrapper, values: readonly string[]): SQL =>
  combineSql(
    "and",
    values.map((value) => sql`${column} is distinct from ${value}`),
  )

const tagMatch = (events: EventTable, key: string, values: readonly string[]): SQL => {
  const column = eventTagColumn(events, key)
  if (column !== undefined) {
    return combineSql(
      "or",
      values.map((value) => sql`${column} = ${value}`),
    )
  }
  return combineSql(
    "or",
    values.map((value) => sql`${events.tags} ->> ${key} = ${value}`),
  )
}

const tagCondition = (
  context: ConditionContext,
  condition: Extract<IssueSearchCondition, { kind: "tag" }>,
): SQL => {
  const matched = tagMatch(context.events, condition.key, condition.values)
  const query = eventMatch(context.db, context.events, matched)
  return condition.negated ? notExists(query) : exists(query)
}

const eventOrOccurrenceCondition = (
  context: ConditionContext,
  eventColumn: AnyPgColumn,
  occurrenceColumn: AnyPgColumn,
  values: readonly string[],
  negated: boolean,
): SQL => {
  const eventQuery = eventMatch(context.db, context.events, inArray(eventColumn, [...values]))
  const occurrenceQuery = occurrenceMatch(context.db, inArray(occurrenceColumn, [...values]))
  return negated
    ? sql`(${notExists(eventQuery)} and ${notExists(occurrenceQuery)})`
    : sql`(${exists(eventQuery)} or ${exists(occurrenceQuery)})`
}

const hasCondition = (
  context: ConditionContext,
  condition: Extract<IssueSearchCondition, { kind: "has" }>,
): SQL => {
  const column = eventTagColumn(context.events, condition.key)
  const matched =
    column === undefined
      ? sql`${context.events.tags} ? ${condition.key} and coalesce(${context.events.tags} ->> ${condition.key}, '') <> ''`
      : and(isNotNull(column), sql`${column} <> ''`)
  const query = eventMatch(context.db, context.events, matched)
  return condition.negated ? notExists(query) : exists(query)
}

const assigneeMatch = (value: string): SQL =>
  value === "none" ? isNull(issues.assigneeId) : eq(issues.assigneeId, value)

const assigneeCondition = (condition: Extract<IssueSearchCondition, { kind: "assignee" }>): SQL => {
  if (condition.negated) {
    return combineSql(
      "and",
      condition.values.map((value) =>
        value === "none"
          ? isNotNull(issues.assigneeId)
          : sql`${issues.assigneeId} is distinct from ${value}`,
      ),
    )
  }
  return combineSql(
    "or",
    condition.values.map((value) => assigneeMatch(value)),
  )
}

const numericField = (context: ConditionContext, field: "times_seen" | "user_count"): SQL => {
  if (field === "times_seen") return sql`${issues.count}`
  return sql`case when ${issues.issueCategory} = 'performance' then (select count(distinct ${issueOccurrences.userKey})::int from ${issueOccurrences} where ${issueOccurrences.projectId} = ${issues.projectId} and ${issueOccurrences.issueId} = ${issues.id}) else (select count(distinct ${context.events.userKey})::int from ${context.events} where ${context.events.projectId} = ${issues.projectId} and ${context.events.issueId} = ${issues.id}) end`
}

const compare = (
  expression: SQLWrapper,
  operator: IssueSearchComparisonOperator,
  value: number,
): SQL => {
  switch (operator) {
    case "=":
      return sql`${expression} = ${value}`
    case "!=":
      return sql`${expression} <> ${value}`
    case ">":
      return sql`${expression} > ${value}`
    case ">=":
      return sql`${expression} >= ${value}`
    case "<":
      return sql`${expression} < ${value}`
    case "<=":
      return sql`${expression} <= ${value}`
    default:
      return sql`${expression} = ${value}`
  }
}

const numericCondition = (
  context: ConditionContext,
  condition: Extract<IssueSearchCondition, { kind: "numeric" | "numeric-in" }>,
): SQL => {
  const field = numericField(context, condition.field)
  if (condition.kind === "numeric") return compare(field, condition.operator, condition.value)
  const values = sql.join(
    condition.values.map((value) => sql`${value}`),
    sql`, `,
  )
  return condition.negated ? sql`${field} not in (${values})` : sql`${field} in (${values})`
}

const dateField = (field: "first_seen" | "last_seen"): AnyPgColumn =>
  field === "first_seen" ? issues.firstSeen : issues.lastSeen

const dateCondition = (
  context: ConditionContext,
  condition: Extract<IssueSearchCondition, { kind: "date-range" | "date-relative" }>,
): SQL => {
  const field = dateField(condition.field)
  const expression =
    condition.kind === "date-relative"
      ? relativeDateSql(field, condition.sign, condition.seconds, context.referenceDate)
      : dateRangeSql(field, condition.range)
  return condition.negated ? sql`not (${expression})` : expression
}

const buildFlags = ({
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

const buildCondition = (context: ConditionContext, condition: IssueSearchCondition): SQL => {
  switch (condition.kind) {
    case "text":
      return sql`strpos(${context.haystack}, lower(${condition.value})) > 0`
    case "status":
      return condition.negated
        ? notInArray(issues.status, [...condition.values])
        : inArray(issues.status, [...condition.values])
    case "level":
      return condition.negated
        ? nullableNotIn(issues.level, [...condition.values])
        : inArray(issues.level, [...condition.values])
    case "priority":
      return condition.negated
        ? notInArray(issues.priority, [...condition.values])
        : inArray(issues.priority, [...condition.values])
    case "issue_category":
      return condition.negated
        ? notInArray(issues.issueCategory, [...condition.values])
        : inArray(issues.issueCategory, [...condition.values])
    case "issue_type":
      return condition.negated
        ? notInArray(issues.issueType, [...condition.values])
        : inArray(issues.issueType, [...condition.values])
    case "environment":
      return eventOrOccurrenceCondition(
        context,
        context.events.environment,
        issueOccurrences.environment,
        condition.values,
        condition.negated,
      )
    case "assigned":
      return condition.negated ? isNull(issues.assigneeId) : isNotNull(issues.assigneeId)
    case "assignee":
      return assigneeCondition(condition)
    case "insight": {
      const expression =
        condition.flag === "new" ? context.flags.fresh : context.flags[condition.flag]
      return condition.negated ? sql`not (${expression})` : expression
    }
    case "release":
      return eventOrOccurrenceCondition(
        context,
        context.events.release,
        issueOccurrences.release,
        condition.values,
        condition.negated,
      )
    case "tag":
      return tagCondition(context, condition)
    case "has":
      return hasCondition(context, condition)
    case "numeric":
    case "numeric-in":
      return numericCondition(context, condition)
    case "date-range":
    case "date-relative":
      return dateCondition(context, condition)
  }
  return sql`true`
}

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
