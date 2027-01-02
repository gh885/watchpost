import { InvalidError } from "@watchpost/failure"
import { Result } from "effect"

import type { IssueSearchDiagnostic, IssueSearchSyntaxToken } from "./engine.ts"

export const rawExpressionTag = (
  token: IssueSearchSyntaxToken,
): "and" | "or" | "lparen" | "rparen" | null => {
  if (token.kind !== "raw") return null
  if (token.value === "(") return "lparen"
  if (token.value === ")") return "rparen"
  if (token.value === "AND") return "and"
  if (token.value === "OR") return "or"
  return null
}

export const SEARCH_COMPARISON_OPERATORS = ["=", "!=", ">", ">=", "<", "<="] as const

export type SearchComparisonOperator = (typeof SEARCH_COMPARISON_OPERATORS)[number]

const NEGATED_SEARCH_OPERATOR: Readonly<Record<string, SearchComparisonOperator>> = {
  "=": "!=",
  "!=": "=",
  ">": "<=",
  ">=": "<",
  "<": ">=",
  "<=": ">",
}

const normalizeSearchOperator = (operator: string): SearchComparisonOperator => {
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

export const effectiveSearchOperator = (
  operator: string,
  negated: boolean,
): SearchComparisonOperator => {
  const normalized = normalizeSearchOperator(operator)
  return negated ? (NEGATED_SEARCH_OPERATOR[normalized] ?? normalized) : normalized
}

export type SearchExpressionItem<N> =
  | { readonly kind: "term"; readonly node: N }
  | { readonly kind: "and" }
  | { readonly kind: "or" }
  | { readonly kind: "lparen" }
  | { readonly kind: "rparen" }

const expressionPrecedence = (operator: "and" | "or"): number => (operator === "and" ? 2 : 1)

type ExpressionStackOperator = "and" | "or" | "("

const applyPendingOperator = <N>(
  output: N[],
  operators: ExpressionStackOperator[],
  group: (operator: "and" | "or", children: readonly N[]) => N,
) => {
  const operator = operators.pop()
  if (operator === undefined || operator === "(") return
  const right = output.pop()
  const left = output.pop()
  if (left === undefined || right === undefined) return
  output.push(group(operator, [left, right]))
}

const reduceOperator = <N>(
  output: N[],
  operators: ExpressionStackOperator[],
  operator: "and" | "or",
  group: (operator: "and" | "or", children: readonly N[]) => N,
) => {
  while (operators.length > 0) {
    const top = operators.at(-1)
    if (
      top === undefined ||
      top === "(" ||
      expressionPrecedence(top) < expressionPrecedence(operator)
    )
      break
    applyPendingOperator(output, operators, group)
  }
  operators.push(operator)
}

export type SearchExpressionNode<C> =
  | {
      readonly kind: "group"
      readonly operator: "and" | "or"
      readonly children: readonly SearchExpressionNode<C>[]
    }
  | { readonly kind: "condition"; readonly condition: C }

export const conditionNode = <C>(condition: C): SearchExpressionNode<C> => ({
  kind: "condition",
  condition,
})

export const groupNodeOf = <C>(
  operator: "and" | "or",
  children: readonly SearchExpressionNode<C>[],
): SearchExpressionNode<C> => {
  const flattened = children.flatMap((child) =>
    child.kind === "group" && child.operator === operator ? child.children : [child],
  )
  if (flattened.length === 1) {
    const single = flattened[0]
    if (single !== undefined) return single
  }
  return { kind: "group", operator, children: flattened }
}

export function buildSearchExpression<N>(
  items: readonly SearchExpressionItem<N>[],
  group: (operator: "and" | "or", children: readonly N[]) => N,
): N | null {
  const output: N[] = []
  const operators: ExpressionStackOperator[] = []
  let expectOperand = true
  for (const item of items) {
    if (item.kind === "term") {
      if (!expectOperand) reduceOperator(output, operators, "and", group)
      output.push(item.node)
      expectOperand = false
    } else if (item.kind === "and" || item.kind === "or") {
      if (!expectOperand) {
        reduceOperator(output, operators, item.kind, group)
        expectOperand = true
      }
    } else if (item.kind === "lparen") {
      if (!expectOperand) reduceOperator(output, operators, "and", group)
      operators.push("(")
      expectOperand = true
    } else {
      while (operators.length > 0) {
        const top = operators.at(-1)
        if (top === "(") break
        applyPendingOperator(output, operators, group)
      }
      if (operators.at(-1) === "(") operators.pop()
      expectOperand = false
    }
  }
  while (operators.length > 0) applyPendingOperator(output, operators, group)
  const [first, ...rest] = output
  if (first === undefined) return null
  return rest.length === 0 ? first : group("and", [first, ...rest])
}

export type SearchParseFailure = readonly [IssueSearchDiagnostic, ...IssueSearchDiagnostic[]]

export const searchParseResult = <A>(
  value: A,
  diagnostics: readonly IssueSearchDiagnostic[],
): Result.Result<A, SearchParseFailure> => {
  const [diagnostic, ...rest] = diagnostics
  if (diagnostic !== undefined) {
    const failure: SearchParseFailure = [diagnostic, ...rest]
    return Result.fail(failure)
  }
  return Result.succeed(value)
}

export const searchParseError = (diagnostics: SearchParseFailure): InvalidError => {
  const [diagnostic] = diagnostics
  return new InvalidError({ reason: diagnostic.reason, detail: diagnostic.type })
}
