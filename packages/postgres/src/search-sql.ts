import { gt, gte, lt, lte, sql, type SQL } from "drizzle-orm"
import type { AnyPgColumn } from "drizzle-orm/pg-core"

import { combineSql } from "./conditions.ts"

export type SqlDateBound = {
  readonly at: number
  readonly inclusive: boolean
}

export type SqlDateRange = {
  readonly from?: SqlDateBound
  readonly to?: SqlDateBound
  readonly notEqual?: number
}

export type SearchExpressionTree<Condition> =
  | { readonly kind: "condition"; readonly condition: Condition }
  | {
      readonly kind: "group"
      readonly operator: "and" | "or"
      readonly children: readonly SearchExpressionTree<Condition>[]
    }

export const dateRangeSql = (column: AnyPgColumn, range: SqlDateRange): SQL =>
  combineSql("and", [
    range.from === undefined
      ? undefined
      : range.from.inclusive
        ? gte(column, new Date(range.from.at))
        : gt(column, new Date(range.from.at)),
    range.to === undefined
      ? undefined
      : range.to.inclusive
        ? lte(column, new Date(range.to.at))
        : lt(column, new Date(range.to.at)),
    range.notEqual === undefined ? undefined : sql`${column} <> ${new Date(range.notEqual)}`,
  ])

export const relativeDateSql = (
  column: AnyPgColumn,
  sign: "+" | "-",
  seconds: number,
  referenceDate: Date,
): SQL => {
  const cutoff = new Date(referenceDate.getTime() - seconds * 1000)
  return sign === "-" ? gte(column, cutoff) : lte(column, cutoff)
}

export const compileSearchExpression = <Condition>(
  node: SearchExpressionTree<Condition>,
  compileCondition: (condition: Condition) => SQL,
): SQL =>
  node.kind === "condition"
    ? compileCondition(node.condition)
    : combineSql(
        node.operator,
        node.children.map((child) => compileSearchExpression(child, compileCondition)),
      )
