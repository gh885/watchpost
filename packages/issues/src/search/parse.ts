import { FilterType } from "@sentry/search-syntax/tokens"
import { LEVEL_VALUES, type Level } from "@watchpost/events/interfaces"
import { Option } from "effect"

import {
  ISSUE_PRIORITY_VALUES,
  ISSUE_STATUS_VALUES,
  type IssuePriority,
  type IssueStatus,
} from "../issue/model.ts"
import {
  parseIssueSearchSyntax,
  splitIssueSearchFreeText,
  type IssueSearchDiagnostic,
  type IssueSearchKeyKind,
  type IssueSearchSyntaxToken,
} from "./syntax.ts"
import {
  comparisonDateRange,
  parseNumericValue,
  parseRelativeDate,
  specificDateRange,
  type DateRange,
} from "./value.ts"

export type { IssueSearchDiagnostic } from "./syntax.ts"
export type { DateRange } from "./value.ts"

export type IssueSearchComparisonOperator = "=" | "!=" | ">" | ">=" | "<" | "<="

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
    }
  | {
      readonly kind: "date-relative"
      readonly field: "first_seen" | "last_seen"
      readonly sign: "+" | "-"
      readonly seconds: number
    }

export type IssueSearchNode =
  | {
      readonly kind: "group"
      readonly operator: "and" | "or"
      readonly children: readonly IssueSearchNode[]
    }
  | { readonly kind: "condition"; readonly condition: IssueSearchCondition }

export interface ParsedIssueSearch {
  readonly expression: IssueSearchNode | null
}

export type IssueSearchResult = {
  readonly parsed: ParsedIssueSearch
  readonly diagnostics: readonly IssueSearchDiagnostic[]
}

const NEGATED_OPERATOR: Readonly<Record<string, IssueSearchComparisonOperator>> = {
  "=": "!=",
  "!=": "=",
  ">": "<=",
  ">=": "<",
  "<": ">=",
  "<=": ">",
}

const normalizeOperator = (operator: string): IssueSearchComparisonOperator => {
  switch (operator) {
    case ">":
      return ">"
    case ">=":
      return ">="
    case "<":
      return "<"
    case "<=":
      return "<="
    case "!=":
      return "!="
    default:
      return "="
  }
}

const effectiveOperator = (operator: string, negated: boolean): IssueSearchComparisonOperator => {
  const normalized = normalizeOperator(operator)
  return negated ? (NEGATED_OPERATOR[normalized] ?? normalized) : normalized
}

const unique = <T>(values: readonly T[]): readonly T[] => [...new Set(values)]

const conditionNode = (condition: IssueSearchCondition): IssueSearchNode => ({
  kind: "condition",
  condition,
})

const groupNode = (
  operator: "and" | "or",
  children: readonly IssueSearchNode[],
): IssueSearchNode => {
  const flattened = children.flatMap((child) =>
    child.kind === "group" && child.operator === operator ? child.children : [child],
  )
  if (flattened.length === 1) {
    const single = flattened[0]
    if (single !== undefined) return single
  }
  return { kind: "group", operator, children: flattened }
}

const isOneOf = <T extends string>(values: readonly T[], value: string): value is T =>
  (values as readonly string[]).includes(value)

const statusOf = (value: string): IssueStatus | null => {
  const lowered = value.toLowerCase()
  if (lowered === "archived") return "ignored"
  return isOneOf(ISSUE_STATUS_VALUES, lowered) ? lowered : null
}

const statusesOf = (values: readonly string[]): readonly IssueStatus[] =>
  unique(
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
  const normalized = unique(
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
    const relative = parseRelativeDate(token.value)
    if (relative === null) return null
    return { kind: "date-relative", field, sign: relative.sign, seconds: relative.seconds }
  }
  if (token.filterType === FilterType.SPECIFIC_DATE) {
    const range = specificDateRange(token.value)
    return range === null ? null : { kind: "date-range", field, range }
  }
  if (token.filterType === FilterType.DATE) {
    const range = comparisonDateRange(token.operator, token.value)
    return range === null ? null : { kind: "date-range", field, range }
  }
  return null
}

const numericCondition = (
  token: Extract<IssueSearchSyntaxToken, { kind: "filter" }>,
): IssueSearchCondition | null => {
  if (token.keyKind !== "times_seen" && token.keyKind !== "user_count") return null
  const field = token.keyKind
  if (token.filterType === FilterType.NUMERIC_IN) {
    const values = token.values.flatMap((value) => {
      const parsed = parseNumericValue(value)
      return parsed === null ? [] : [parsed]
    })
    if (values.length === 0) return null
    return { kind: "numeric-in", field, values, negated: token.negated }
  }
  const parsed = parseNumericValue(token.value)
  if (parsed === null) return null
  return {
    kind: "numeric",
    field,
    operator: effectiveOperator(token.operator, token.negated),
    value: parsed,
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
        values: unique(token.values.flatMap((value) => levelOf(value) ?? [])),
        negated,
      }
    case "priority":
      return {
        kind: "priority",
        values: unique(token.values.flatMap((value) => priorityOf(value) ?? [])),
        negated,
      }
    case "environment":
      return { kind: "environment", values: unique(token.values), negated }
    case "assigned":
      return assigneeCondition(token.values, negated)
    case "release":
      return { kind: "release", values: unique(token.values), negated }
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
        values: unique(token.values),
        negated,
      }
  }
  return null
}

type StackOperator = "and" | "or" | "("

interface ExpressionItem {
  readonly kind: "term" | "operator" | "lparen" | "rparen" | "and" | "or"
  readonly node?: IssueSearchNode
  readonly operator?: "and" | "or"
}

const tokenItems = (token: IssueSearchSyntaxToken): readonly ExpressionItem[] => {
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
    const nodes = words.map((word) => conditionNode({ kind: "text" as const, value: word }))
    return [{ kind: "term", node: groupNode("and", nodes) }]
  }
  if (token.value === "(") return [{ kind: "lparen" }]
  if (token.value === ")") return [{ kind: "rparen" }]
  if (token.value === "AND") return [{ kind: "and" }]
  if (token.value === "OR") return [{ kind: "or" }]
  return []
}

const precedence = (operator: "and" | "or"): number => (operator === "and" ? 2 : 1)

const applyPendingOperator = (output: IssueSearchNode[], operators: StackOperator[]) => {
  const operator = operators.pop()
  if (operator === undefined || operator === "(") return
  const right = output.pop()
  const left = output.pop()
  if (left === undefined || right === undefined) return
  output.push(groupNode(operator, [left, right]))
}

const reduceOperator = (
  output: IssueSearchNode[],
  operators: StackOperator[],
  operator: "and" | "or",
) => {
  while (operators.length > 0) {
    const top = operators.at(-1)
    if (top === undefined || top === "(" || precedence(top) < precedence(operator)) break
    applyPendingOperator(output, operators)
  }
  operators.push(operator)
}

interface ExpressionState {
  readonly output: IssueSearchNode[]
  readonly operators: StackOperator[]
  expectOperand: boolean
}

const handleTerm = (state: ExpressionState, item: ExpressionItem) => {
  if (item.node === undefined) return
  if (!state.expectOperand) reduceOperator(state.output, state.operators, "and")
  state.output.push(item.node)
  state.expectOperand = false
}

const handleOperator = (state: ExpressionState, operator: "and" | "or") => {
  if (state.expectOperand) return
  reduceOperator(state.output, state.operators, operator)
  state.expectOperand = true
}

const handleLeftParen = (state: ExpressionState) => {
  if (!state.expectOperand) reduceOperator(state.output, state.operators, "and")
  state.operators.push("(")
  state.expectOperand = true
}

const handleRightParen = (state: ExpressionState) => {
  while (state.operators.length > 0) {
    const top = state.operators.at(-1)
    if (top === "(") break
    applyPendingOperator(state.output, state.operators)
  }
  if (state.operators.at(-1) === "(") state.operators.pop()
  state.expectOperand = false
}

const buildExpression = (items: readonly ExpressionItem[]): IssueSearchNode | null => {
  const state: ExpressionState = { output: [], operators: [], expectOperand: true }
  for (const item of items) {
    if (item.kind === "term") handleTerm(state, item)
    else if (item.kind === "and" || item.kind === "or") handleOperator(state, item.kind)
    else if (item.kind === "lparen") handleLeftParen(state)
    else if (item.kind === "rparen") handleRightParen(state)
  }
  while (state.operators.length > 0) applyPendingOperator(state.output, state.operators)
  const [first, ...rest] = state.output
  if (first === undefined) return null
  return rest.length === 0 ? first : groupNode("and", [first, ...rest])
}

export function parseIssueSearch(search: Option.Option<string>): IssueSearchResult {
  const query = Option.getOrElse(search, () => "")
  const syntax = parseIssueSearchSyntax(query)
  const expression = buildExpression(syntax.tokens.flatMap(tokenItems))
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
