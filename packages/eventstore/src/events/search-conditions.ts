import {
  eventSearchFieldForKey,
  type EventSearchCondition,
  type EventSearchField,
  type EventSearchNode,
} from "@watchpost/issues"
import { combineSql } from "@watchpost/postgres"
import { and, gt, gte, isNotNull, isNull, lt, lte, or, sql, type SQL } from "drizzle-orm"
import type { AnyPgColumn } from "drizzle-orm/pg-core"

import { events } from "./tables.ts"

const FIELD_COLUMNS: Readonly<Record<EventSearchField, AnyPgColumn>> = {
  event_id: events.eventId,
  title: events.title,
  type: events.type,
  level: events.level,
  environment: events.environment,
  release: events.release,
  transaction: events.transaction,
  trace_id: events.traceId,
  user: events.userKey,
  browser: events.browser,
  os: events.os,
  device: events.device,
  url: events.url,
  platform: events.platform,
}

const fieldColumn = (field: EventSearchField): AnyPgColumn => FIELD_COLUMNS[field]

const columnValueMatch = (column: AnyPgColumn, field: EventSearchField, value: string): SQL =>
  field === "event_id" ? sql`lower(${column}) = ${value.toLowerCase()}` : sql`${column} = ${value}`

const columnValueDistinct = (column: AnyPgColumn, field: EventSearchField, value: string): SQL =>
  field === "event_id"
    ? sql`lower(${column}) is distinct from ${value.toLowerCase()}`
    : sql`${column} is distinct from ${value}`

const fieldCondition = (condition: Extract<EventSearchCondition, { kind: "field" }>): SQL => {
  const column = fieldColumn(condition.field)
  return condition.negated
    ? combineSql(
        "and",
        condition.values.map((value) => columnValueDistinct(column, condition.field, value)),
      )
    : combineSql(
        "or",
        condition.values.map((value) => columnValueMatch(column, condition.field, value)),
      )
}

const tagCondition = (condition: Extract<EventSearchCondition, { kind: "tag" }>): SQL => {
  const value = sql`${events.tags} ->> ${condition.key}`
  return condition.negated
    ? combineSql(
        "and",
        condition.values.map((item) => sql`${value} is distinct from ${item}`),
      )
    : combineSql(
        "or",
        condition.values.map((item) => sql`${value} = ${item}`),
      )
}

const hasCondition = (condition: Extract<EventSearchCondition, { kind: "has" }>): SQL => {
  const field = eventSearchFieldForKey(condition.key)
  if (field !== null) {
    const column = fieldColumn(field)
    const present = and(isNotNull(column), sql`${column} <> ''`)
    return condition.negated
      ? (or(isNull(column), sql`${column} = ''`) ?? sql`false`)
      : (present ?? sql`false`)
  }
  const present = sql`jsonb_exists(${events.tags}, ${condition.key}) and coalesce(${events.tags} ->> ${condition.key}, '') <> ''`
  return condition.negated ? sql`not (${present})` : present
}

const dateRangeFilter = (
  range: Extract<EventSearchCondition, { kind: "date-range" }>["range"],
): SQL =>
  combineSql("and", [
    range.from === undefined
      ? undefined
      : range.from.inclusive
        ? gte(events.timestamp, new Date(range.from.at))
        : gt(events.timestamp, new Date(range.from.at)),
    range.to === undefined
      ? undefined
      : range.to.inclusive
        ? lte(events.timestamp, new Date(range.to.at))
        : lt(events.timestamp, new Date(range.to.at)),
    range.notEqual === undefined
      ? undefined
      : sql`${events.timestamp} <> ${new Date(range.notEqual)}`,
  ])

const dateCondition = (
  condition: Extract<EventSearchCondition, { kind: "date-range" | "date-relative" }>,
  referenceDate: Date,
): SQL => {
  if (condition.kind === "date-relative") {
    const cutoff = new Date(referenceDate.getTime() - condition.seconds * 1000)
    return condition.sign === "-" ? gte(events.timestamp, cutoff) : lte(events.timestamp, cutoff)
  }
  const range = dateRangeFilter(condition.range)
  return condition.negated ? sql`not (${range})` : range
}

const buildCondition = (condition: EventSearchCondition, referenceDate: Date): SQL => {
  switch (condition.kind) {
    case "field":
      return fieldCondition(condition)
    case "tag":
      return tagCondition(condition)
    case "has":
      return hasCondition(condition)
    case "date-range":
    case "date-relative":
      return dateCondition(condition, referenceDate)
    default: {
      const exhaustive: never = condition
      throw new Error(`Unsupported event search condition: ${JSON.stringify(exhaustive)}`)
    }
  }
}

const buildNode = (node: EventSearchNode, referenceDate: Date): SQL =>
  node.kind === "condition"
    ? buildCondition(node.condition, referenceDate)
    : combineSql(
        node.operator,
        node.children.map((child) => buildNode(child, referenceDate)),
      )

export const eventSearchCondition = (
  expression: EventSearchNode | null,
  referenceDate: Date,
): SQL | undefined => (expression === null ? undefined : buildNode(expression, referenceDate))
