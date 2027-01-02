import { combineSql, containsPattern, dateRangeSql, relativeDateSql } from "@watchpost/postgres"
import {
  eq,
  inArray,
  isNotNull,
  isNull,
  notInArray,
  sql,
  type SQL,
  type SQLWrapper,
} from "drizzle-orm"
import { absurd } from "effect"

import { issues } from "../schema.ts"
import { issueSearchText } from "../search-text.ts"
import type { IssueSearchComparisonOperator, IssueSearchCondition } from "../search/parse.ts"
import type { FactCondition } from "./fact-conditions.ts"
import type { IssueInsightFlags } from "./insights.ts"
import type { IssueMetrics } from "./metrics.ts"

export type ConditionContext = {
  readonly metrics: IssueMetrics
  readonly referenceDate: Date
  readonly flags: IssueInsightFlags
}

const nullableNotIn = (column: SQLWrapper, values: readonly string[]): SQL =>
  combineSql(
    "and",
    values.map((value) => sql`${column} is distinct from ${value}`),
  )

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
    condition.values.map((value) =>
      value === "none" ? isNull(issues.assigneeId) : eq(issues.assigneeId, value),
    ),
  )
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
  }
  return absurd(operator)
}

export const buildCondition = (
  context: ConditionContext,
  condition: Exclude<IssueSearchCondition, FactCondition>,
): SQL => {
  switch (condition.kind) {
    case "text":
      return sql`${issueSearchText(issues)} like lower(${containsPattern(condition.value)})`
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
    case "assigned":
      return condition.negated ? isNull(issues.assigneeId) : isNotNull(issues.assigneeId)
    case "assignee":
      return assigneeCondition(condition)
    case "insight": {
      const expression =
        condition.flag === "new" ? context.flags.fresh : context.flags[condition.flag]
      return condition.negated ? sql`not (${expression})` : sql`(${expression})`
    }
    case "numeric":
    case "numeric-in": {
      const field =
        condition.field === "times_seen" ? sql<number>`${issues.count}` : context.metrics.users
      if (condition.kind === "numeric") return compare(field, condition.operator, condition.value)
      return condition.negated
        ? notInArray(field, [...condition.values])
        : inArray(field, [...condition.values])
    }
    case "date-range":
    case "date-relative": {
      const field = condition.field === "first_seen" ? issues.firstSeen : issues.lastSeen
      const expression =
        condition.kind === "date-relative"
          ? relativeDateSql(field, condition.sign, condition.seconds, context.referenceDate)
          : dateRangeSql(field, condition.range)
      return condition.negated ? sql`not (${expression})` : expression
    }
  }
  return absurd(condition)
}
