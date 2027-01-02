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

export const dateRangeSql = (column: AnyPgColumn, { from, to, notEqual }: SqlDateRange): SQL => {
  const conditions: SQL[] = []
  if (from !== undefined) {
    const after = from.inclusive ? gte : gt
    conditions.push(after(column, new Date(from.at)))
  }
  if (to !== undefined) {
    const before = to.inclusive ? lte : lt
    conditions.push(before(column, new Date(to.at)))
  }
  if (notEqual !== undefined) conditions.push(sql`${column} <> ${new Date(notEqual)}`)
  return combineSql("and", conditions)
}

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
