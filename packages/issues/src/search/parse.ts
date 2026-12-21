import { FilterType } from "@sentry/search-syntax/tokens"
import { LEVEL_VALUES, type Level } from "@watchpost/events/interfaces"
import { Array, Option } from "effect"

import {
  ISSUE_CATEGORY_VALUES,
  ISSUE_PRIORITY_VALUES,
  ISSUE_STATUS_VALUES,
  ISSUE_TYPE_VALUES,
  type IssueCategory,
  type IssuePriority,
  type IssueStatus,
  type IssueType,
} from "../issue/model.ts"
import {
  buildSearchExpression,
  conditionNode,
  effectiveSearchOperator,
  groupNodeOf,
  parseIssueSearchSyntax,
  rawExpressionTag,
  splitIssueSearchFreeText,
  type IssueSearchDiagnostic,
  type IssueSearchKeyKind,
  type IssueSearchSyntaxToken,
  type SearchComparisonOperator,
  type SearchExpressionItem,
  type SearchExpressionNode,
} from "./syntax.ts"
import { comparisonDateRange, specificDateRange, type DateRange } from "./value.ts"

export type { IssueSearchDiagnostic } from "./syntax.ts"
export type { DateRange } from "./value.ts"

export type IssueSearchComparisonOperator = SearchComparisonOperator

export type IssueSearchCondition =
  | { readonly kind: "text"; readonly value: string }
  | { readonly kind: "status"; readonly values: readonly IssueStatus[]; readonly negated: boolean }
  | { readonly kind: "level"; readonly values: readonly Level[]; readonly negated: boolean }
  | {
      readonly kind: "priority"
      readonly values: readonly IssuePriority[]
      readonly negated: boolean
    }
  | {
      readonly kind: "issue_category"
      readonly values: readonly IssueCategory[]
      readonly negated: boolean
    }
  | {
      readonly kind: "issue_type"
      readonly values: readonly IssueType[]
      readonly negated: boolean
    }
  | {
      readonly kind: "environment"
      readonly values: readonly string[]
      readonly negated: boolean
    }
  | { readonly kind: "assigned"; readonly negated: boolean }
  | {
      readonly kind: "assignee"
      readonly values: readonly string[]
      readonly negated: boolean
    }
  | {
      readonly kind: "insight"
      readonly flag: "new" | "ongoing" | "escalating" | "regressed"
      readonly negated: boolean
    }
  | { readonly kind: "release"; readonly values: readonly string[]; readonly negated: boolean }
  | {
      readonly kind: "tag"
      readonly key: string
      readonly values: readonly string[]
      readonly negated: boolean
    }
  | { readonly kind: "has"; readonly key: string; readonly negated: boolean }
  | {
      readonly kind: "numeric"
      readonly field: "times_seen" | "user_count"
      readonly operator: IssueSearchComparisonOperator
      readonly value: number
    }
  | {
      readonly kind: "numeric-in"
      readonly field: "times_seen" | "user_count"
      readonly values: readonly number[]
      readonly negated: boolean
    }
  | {
      readonly kind: "date-range"
      readonly field: "first_seen" | "last_seen"
      readonly range: DateRange
      readonly negated: boolean
    }
  | {
      readonly kind: "date-relative"
      readonly field: "first_seen" | "last_seen"
      readonly sign: "+" | "-"
      readonly seconds: number
      readonly negated: boolean
    }

export type IssueSearchNode = SearchExpressionNode<IssueSearchCondition>

export interface ParsedIssueSearch {
  readonly expression: IssueSearchNode | null
}

export type IssueSearchResult = {
  readonly parsed: ParsedIssueSearch
  readonly diagnostics: readonly IssueSearchDiagnostic[]
}

const isOneOf = <T extends string>(values: readonly T[], value: string): value is T =>
  (values as readonly string[]).includes(value)

const statusOf = (value: string): IssueStatus | null => {
  const lowered = value.toLowerCase()
  if (lowered === "archived") return "ignored"
  return isOneOf(ISSUE_STATUS_VALUES, lowered) ? lowered : null
}

const statusesOf = (values: readonly string[]): readonly IssueStatus[] =>
  Array.dedupe(
    values.flatMap((value) => {
      const status = statusOf(value)
      return status === null ? [] : [status]
    }),
  )

const levelOf = (value: string): Level | null => {
  const lowered = value.toLowerCase()
  return isOneOf(LEVEL_VALUES, lowered) ? lowered : null
}

const priorityOf = (value: string): IssuePriority | null => {
  const lowered = value.toLowerCase()
  return isOneOf(ISSUE_PRIORITY_VALUES, lowered) ? lowered : null
}

const issueCategoryOf = (value: string): IssueCategory | null => {
  const lowered = value.toLowerCase()
  return isOneOf(ISSUE_CATEGORY_VALUES, lowered) ? lowered : null
}

const issueTypeOf = (value: string): IssueType | null => {
  const lowered = value.toLowerCase()
  return isOneOf(ISSUE_TYPE_VALUES, lowered) ? lowered : null
}

const applyIs = (
  token: Extract<IssueSearchSyntaxToken, { kind: "filter" }>,
): IssueSearchCondition | null => {
  const raw = token.values[0]
  if (raw === undefined) return null
  const value = raw.toLowerCase()
  if (value === "assigned") return { kind: "assigned", negated: token.negated }
  if (value === "unassigned") return { kind: "assigned", negated: !token.negated }
  if (value === "new" || value === "ongoing" || value === "escalating" || value === "regressed") {
    return { kind: "insight", flag: value, negated: token.negated }
  }
  return { kind: "status", values: statusesOf([value]), negated: token.negated }
}

const assigneeCondition = (values: readonly string[], negated: boolean): IssueSearchCondition => {
  const normalized = Array.dedupe(
    values.map((value) => (value.toLowerCase() === "none" ? "none" : value)),
  )
  if (normalized.length === 1 && normalized[0] === "none") {
    return { kind: "assigned", negated: !negated }
  }
  return { kind: "assignee", values: normalized, negated }
}

const dateFieldOf = (keyKind: IssueSearchKeyKind): "first_seen" | "last_seen" =>
  keyKind === "first_seen" ? "first_seen" : "last_seen"

const dateCondition = (
  token: Extract<IssueSearchSyntaxToken, { kind: "filter" }>,
): IssueSearchCondition | null => {
  if (token.keyKind !== "first_seen" && token.keyKind !== "last_seen") return null
  const field = dateFieldOf(token.keyKind)
  if (token.filterType === FilterType.RELATIVE_DATE) {
    const relative = token.relativeDate
    if (relative === undefined) return null
    return {
      kind: "date-relative",
      field,
      sign: relative.sign,
      seconds: relative.seconds,
      negated: token.negated,
    }
  }
  if (token.filterType === FilterType.SPECIFIC_DATE) {
    const range = specificDateRange(token.value)
    return range === null ? null : { kind: "date-range", field, range, negated: token.negated }
  }
  if (token.filterType === FilterType.DATE) {
    const range = comparisonDateRange(token.operator, token.value)
    return range === null ? null : { kind: "date-range", field, range, negated: token.negated }
  }
  return null
}

const numericCondition = (
  token: Extract<IssueSearchSyntaxToken, { kind: "filter" }>,
): IssueSearchCondition | null => {
  if (token.keyKind !== "times_seen" && token.keyKind !== "user_count") return null
  const field = token.keyKind
  if (token.filterType === FilterType.NUMERIC_IN) {
    if (token.numbers === undefined || token.numbers.length === 0) return null
    return { kind: "numeric-in", field, values: token.numbers, negated: token.negated }
  }
  if (token.number === undefined) return null
  return {
    kind: "numeric",
    field,
    operator: effectiveSearchOperator(token.operator, token.negated),
    value: token.number,
  }
}

const applyFilterCondition = (
  token: Extract<IssueSearchSyntaxToken, { kind: "filter" }>,
): IssueSearchCondition | null => {
  const negated = token.negated
  switch (token.keyKind) {
    case "is":
      return applyIs(token)
    case "status":
      return { kind: "status", values: statusesOf(token.values), negated }
    case "level":
      return {
        kind: "level",
        values: Array.dedupe(token.values.flatMap((value) => levelOf(value) ?? [])),
        negated,
      }
    case "priority":
      return {
        kind: "priority",
        values: Array.dedupe(token.values.flatMap((value) => priorityOf(value) ?? [])),
        negated,
      }
    case "issue_category":
      return {
        kind: "issue_category",
        values: Array.dedupe(token.values.flatMap((value) => issueCategoryOf(value) ?? [])),
        negated,
      }
    case "issue_type":
      return {
        kind: "issue_type",
        values: Array.dedupe(token.values.flatMap((value) => issueTypeOf(value) ?? [])),
        negated,
      }
    case "environment":
      return { kind: "environment", values: Array.dedupe(token.values), negated }
    case "assigned":
      return assigneeCondition(token.values, negated)
    case "release":
      return { kind: "release", values: Array.dedupe(token.values), negated }
    case "has": {
      const key = (token.values[0] ?? token.value).toLowerCase()
      return key === "" ? null : { kind: "has", key, negated }
    }
    case "times_seen":
    case "user_count":
      return numericCondition(token)
    case "first_seen":
    case "last_seen":
      return dateCondition(token)
    case "tag":
      return {
        kind: "tag",
        key: token.key.toLowerCase(),
        values: Array.dedupe(token.values),
        negated,
      }
    case "timestamp":
    case "event":
      return null
  }
  return null
}

const tokenItems = (
  token: IssueSearchSyntaxToken,
): readonly SearchExpressionItem<IssueSearchNode>[] => {
  if (token.invalid !== null) return []
  if (token.kind === "filter") {
    const condition = applyFilterCondition(token)
    return condition === null ? [] : [{ kind: "term", node: conditionNode(condition) }]
  }
  if (token.kind === "text") {
    if (token.value === "") return []
    if (token.quoted) {
      return [{ kind: "term", node: conditionNode({ kind: "text", value: token.value }) }]
    }
    const words = splitIssueSearchFreeText(token.value)
    if (words.length === 0) return []
    const nodes: readonly IssueSearchNode[] = words.map((word) =>
      conditionNode<IssueSearchCondition>({ kind: "text", value: word }),
    )
    return [{ kind: "term", node: groupNodeOf("and", nodes) }]
  }
  const tag = rawExpressionTag(token)
  return tag === null ? [] : [{ kind: tag }]
}

export function parseIssueSearch(search: Option.Option<string>): IssueSearchResult {
  const query = Option.getOrElse(search, () => "")
  const syntax = parseIssueSearchSyntax(query)
  const expression = buildSearchExpression(syntax.tokens.flatMap(tokenItems), groupNodeOf)
  return { parsed: { expression }, diagnostics: syntax.diagnostics }
}

const collectEnvironments = (node: IssueSearchNode, result: string[]) => {
  if (node.kind === "condition") {
    if (node.condition.kind === "environment" && !node.condition.negated) {
      for (const value of node.condition.values) {
        if (!result.includes(value)) result.push(value)
      }
    }
    return
  }
  if (node.operator === "and") {
    for (const child of node.children) collectEnvironments(child, result)
  }
}

export const issueSearchEnvironments = (expression: IssueSearchNode | null): readonly string[] => {
  if (expression === null) return []
  const result: string[] = []
  collectEnvironments(expression, result)
  return result
}
