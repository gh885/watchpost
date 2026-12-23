import { and, eq, inArray, or, sql, type SQL } from "drizzle-orm"
import { check, type AnyPgColumn } from "drizzle-orm/pg-core"
import { Option } from "effect"

export const whenSome = <A, B>(option: Option.Option<A>, fn: (value: A) => B): B | undefined =>
  Option.isSome(option) ? fn(option.value) : undefined

export const combineSql = (operator: "and" | "or", children: readonly (SQL | undefined)[]): SQL => {
  const valid = children.filter((child): child is SQL => child !== undefined)
  if (valid.length === 0) return operator === "and" ? sql`true` : sql`false`
  if (valid.length === 1) {
    const single = valid[0]
    if (single !== undefined) return single
  }
  return (operator === "and" ? and(...valid) : or(...valid)) ?? sql`true`
}

export const enumCheck = (
  name: string,
  column: AnyPgColumn,
  values: readonly (string | number)[],
) =>
  check(
    name,
    sql`${column} in (${sql
      .join(
        values.map((value) => sql`${value}`),
        sql`, `,
      )
      .inlineParams()})`,
  )

export const escapeLike = (value: string): string =>
  value.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_")

export const containsPattern = (value: string): string => `%${escapeLike(value)}%`

export const inOrEq = (column: AnyPgColumn, values: readonly unknown[]): SQL => {
  const [first, ...rest] = values
  return first !== undefined && rest.length === 0 ? eq(column, first) : inArray(column, [...values])
}
