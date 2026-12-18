import { type Queryable, toDate, whenSome } from "@watchpost/postgres"
import {
  and,
  eq,
  exists,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  max,
  notExists,
  notInArray,
  or,
  sql,
  type SQL,
  type SQLWrapper,
} from "drizzle-orm"
import { alias, type AnyPgColumn } from "drizzle-orm/pg-core"

import {
  issueSearchEnvironments,
  type IssueSearchCondition,
  type IssueSearchNode,
} from "../../../search/parse.ts"
import type { EventTable } from "../../event-table.ts"
import type { ListOptions } from "../../service.ts"
import { groupReleases, issueActivities, issues } from "../../tables.ts"
import { eventMatch, type IssueMetrics } from "./metrics.ts"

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

const combine = (operator: "and" | "or", children: readonly (SQL | undefined)[]): SQL => {
  const valid = children.filter((child): child is SQL => child !== undefined)
  if (valid.length === 0) return operator === "and" ? sql`true` : sql`false`
  if (valid.length === 1) {
    const single = valid[0]
    if (single !== undefined) return single
  }
  const combined = operator === "and" ? and(...valid) : or(...valid)
  return combined ?? sql`true`
}

const nullableNotIn = (column: SQLWrapper, values: readonly string[]): SQL =>
  combine(
    "and",
    values.map((value) => sql`${column} is distinct from ${value}`),
  )

const eventColumnForTag = (events: EventTable, key: string): AnyPgColumn | undefined => {
  switch (key) {
    case "environment":
      return events.environment
    case "release":
      return events.release
    case "user":
      return events.userKey
    case "browser":
      return events.browser
    case "os":
      return events.os
    case "device":
      return events.device
    case "url":
      return events.url
    case "transaction":
      return events.transaction
    case "trace":
      return events.traceId
    case "platform":
      return events.platform
    case "level":
      return events.level
    case "interface_type":
      return events.type
    default:
      return undefined
  }
}

const tagMatch = (events: EventTable, key: string, values: readonly string[]): SQL => {
  const column = eventColumnForTag(events, key)
  if (column !== undefined) {
    return combine(
      "or",
      values.map((value) => sql`${column} = ${value}`),
    )
  }
  return combine(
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

const eventValueCondition = (
  context: ConditionContext,
  column: AnyPgColumn,
  values: readonly string[],
  negated: boolean,
): SQL => {
  const query = eventMatch(context.db, context.events, inArray(column, [...values]))
  return negated ? notExists(query) : exists(query)
}

const hasCondition = (
  context: ConditionContext,
  condition: Extract<IssueSearchCondition, { kind: "has" }>,
): SQL => {
  const column = eventColumnForTag(context.events, condition.key)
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
    return combine(
      "and",
      condition.values.map((value) =>
        value === "none"
          ? isNotNull(issues.assigneeId)
          : sql`${issues.assigneeId} is distinct from ${value}`,
      ),
    )
  }
  return combine(
    "or",
    condition.values.map((value) => assigneeMatch(value)),
  )
}

const numericField = (context: ConditionContext, field: "times_seen" | "user_count"): SQL => {
  if (field === "times_seen") return sql`${issues.count}`
  return sql`(select count(distinct ${context.events.userKey})::int from ${context.events} where ${context.events.projectId} = ${issues.projectId} and ${context.events.issueId} = ${issues.id})`
}

const compare = (
  expression: SQLWrapper,
  operator: "=" | "!=" | ">" | ">=" | "<" | "<=",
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
  if (condition.kind === "date-relative") {
    const cutoff = (context.referenceDate.getTime() / 1000 - condition.seconds) * 1000
    const at = new Date(cutoff)
    return condition.sign === "-" ? gte(field, at) : lte(field, at)
  }
  const { range } = condition
  return combine("and", [
    range.from === undefined
      ? undefined
      : range.from.inclusive
        ? gte(field, new Date(range.from.at))
        : gt(field, new Date(range.from.at)),
    range.to === undefined
      ? undefined
      : range.to.inclusive
        ? lte(field, new Date(range.to.at))
        : lt(field, new Date(range.to.at)),
    range.notEqual === undefined ? undefined : sql`${field} <> ${new Date(range.notEqual)}`,
  ])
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
    case "environment":
      return eventValueCondition(
        context,
        context.events.environment,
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
      return eventValueCondition(
        context,
        context.events.release,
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

const buildNode = (context: ConditionContext, node: IssueSearchNode): SQL => {
  if (node.kind === "condition") return buildCondition(context, node.condition)
  return combine(
    node.operator,
    node.children.map((child) => buildNode(context, child)),
  )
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
    exists(eventMatch(db, events, inArray(events.environment, [...values])))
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
    parsed.expression === null ? undefined : buildNode(context, parsed.expression),
    whenSome(options.cursor, (cursor) =>
      sortMetric !== undefined
        ? sql`(${sortMetric}, ${issues.lastSeen}, ${issues.id}) < (${cursor.count ?? 0}, ${new Date(cursor.timestamp)}, ${cursor.id}::uuid)`
        : sql`(${sortTimestamp}, ${issues.id}) < (${new Date(cursor.timestamp)}, ${cursor.id}::uuid)`,
    ),
  ]
}
