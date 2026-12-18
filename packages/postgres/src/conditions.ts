import { and, or, sql, type SQL } from "drizzle-orm"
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
