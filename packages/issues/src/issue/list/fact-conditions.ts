import { events } from "@watchpost/eventstore/db"
import { inOrEq } from "@watchpost/postgres"
import { inArray, sql, type SQL } from "drizzle-orm"

import { eventTagColumn } from "../event-tag-columns.ts"
import type { FactSource } from "../fact-scope.ts"
import type { IssueSearchCondition } from "../search/parse.ts"

export type FactCondition = Extract<
  IssueSearchCondition,
  { kind: "environment" | "release" | "tag" | "has" }
>

export const isFactCondition = (condition: IssueSearchCondition): condition is FactCondition =>
  condition.kind === "environment" ||
  condition.kind === "release" ||
  condition.kind === "tag" ||
  condition.kind === "has"

const tagValue = (source: FactSource, key: string) => {
  switch (key) {
    case "environment":
      return source.environment
    case "release":
      return source.release
    case "trace":
      return source.traceId
    case "user":
      return source.userKey
    default:
      return source === events
        ? (eventTagColumn(key) ?? sql`${events.tags} ->> ${key}`)
        : sql`null::text`
  }
}

const matchFact = (source: FactSource, condition: FactCondition): SQL => {
  if (condition.kind === "has") return sql`coalesce(${tagValue(source, condition.key)}, '') <> ''`
  if (condition.kind === "tag")
    return inArray(sql`${tagValue(source, condition.key)}`, [...condition.values])
  return inOrEq(source[condition.kind], condition.values)
}

export const factCondition = (source: FactSource, condition: FactCondition): SQL => {
  const match = matchFact(source, condition)
  return condition.negated ? sql`(${match}) is not true` : match
}
