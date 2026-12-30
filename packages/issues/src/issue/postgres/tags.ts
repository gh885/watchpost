import { Db, atDatabase, decodeRows, toDate, whenSome } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  isNotNull,
  lt,
  or,
  sql,
  type SQLWrapper,
} from "drizzle-orm"
import { Array, Effect, Option, Schema } from "effect"

import { eventTagColumn, eventTagColumnNames, type EventTable } from "../event-table.ts"
import type { IssueId, IssueTagSort } from "../model.ts"
import type { IssueTagsOptions } from "../service.ts"
import { issues } from "../tables.ts"

const tagValueRows = (
  rows: readonly { readonly value: string | null; readonly count: number }[],
) => ({
  values: rows.flatMap((row) =>
    row.value === null ? [] : [{ value: row.value, count: row.count }],
  ),
})

const tagValueSearch = (value: SQLWrapper, term: string | undefined): SQLWrapper | undefined =>
  term !== undefined && term !== "" ? sql`strpos(lower(${value}), lower(${term})) > 0` : undefined

export const listTagValues = Effect.fn("IssueStore.tagValues")(function* (
  events: EventTable,
  projectId: ProjectId,
  key: string,
  search: Option.Option<string>,
  limit: number,
) {
  const db = yield* Db
  const term = Option.getOrUndefined(search)
  const max = Math.max(1, Math.min(limit, 50))
  const keyName = key.toLowerCase()
  if (keyName === "assigned") {
    const rows = yield* db
      .select({ value: sql<string | null>`${issues.assigneeId}`, count: count() })
      .from(issues)
      .where(
        and(
          eq(issues.projectId, projectId),
          isNotNull(issues.assigneeId),
          tagValueSearch(issues.assigneeId, term),
        ),
      )
      .groupBy(issues.assigneeId)
      .orderBy(desc(count()), asc(issues.assigneeId))
      .limit(max)
      .pipe(atDatabase)
    return tagValueRows(rows)
  }
  const column = eventTagColumn(events, keyName)
  if (column !== undefined) {
    const rows = yield* db
      .select({ value: sql<string | null>`${column}`, count: count() })
      .from(events)
      .where(
        and(
          eq(events.projectId, projectId),
          isNotNull(column),
          sql`${column} <> ''`,
          tagValueSearch(column, term),
        ),
      )
      .groupBy(column)
      .orderBy(desc(count()), asc(column))
      .limit(max)
      .pipe(atDatabase)
    return tagValueRows(rows)
  }
  const valueExpr = sql<string | null>`${events.tags} ->> ${keyName}`
  const rows = yield* db
    .select({ value: valueExpr.as("tag_value"), count: count() })
    .from(events)
    .where(
      and(
        eq(events.projectId, projectId),
        sql`jsonb_exists(${events.tags}, ${keyName})`,
        sql`${valueExpr} <> ''`,
        tagValueSearch(valueExpr, term),
      ),
    )
    .groupBy(sql`"tag_value"`)
    .orderBy(desc(count()), asc(sql`"tag_value"`))
    .limit(max)
    .pipe(atDatabase)
  return tagValueRows(rows)
})

export const listTagKeys = Effect.fn("IssueStore.tagKeys")(function* (
  events: EventTable,
  projectId: ProjectId,
  search: Option.Option<string>,
  limit: number,
) {
  const term = Option.getOrUndefined(search)
  const max = Math.max(1, Math.min(limit, 50))
  const { rows } = yield* (yield* Db)
    .execute<{ value: string; count: number }>(sql`
      select tag_key as value, count(*)::int as count
      from ${events}
      cross join lateral jsonb_object_keys(${events.tags}) as tag_key
      where ${events.projectId} = ${projectId}
        and ${term !== undefined && term !== "" ? sql`strpos(lower(tag_key), lower(${term})) > 0` : sql`true`}
      group by tag_key
      order by count(*) desc, tag_key asc
      limit ${max}
    `)
    .pipe(atDatabase)
  return { keys: rows.map((row) => ({ value: row.value, count: row.count })) }
})

const tagOrder = (
  sort: IssueTagSort,
  fields: {
    readonly value: SQLWrapper
    readonly maxTimestamp: SQLWrapper
    readonly count: SQLWrapper
  },
) => {
  const descending = sort.startsWith("-")
  const field = descending ? sort.slice(1) : sort
  const column =
    field === "value" ? fields.value : field === "last_seen" ? fields.maxTimestamp : fields.count
  return (descending ? desc : asc)(column)
}

const issueTagPageRowSchema = Schema.Struct({
  key: Schema.String,
  value: Schema.String,
  count: Schema.Int,
  maxTimestamp: Schema.Date,
  total: Schema.Int,
  inPage: Schema.Boolean,
})

export const listIssueTags = Effect.fn("IssueStore.tags")(function* (
  events: EventTable,
  projectId: ProjectId,
  issueId: IssueId,
  options: IssueTagsOptions,
) {
  const db = yield* Db
  const matchedColumns = eventTagColumnNames(events).filter(
    ([key]) => Option.isNone(options.key) || options.key.value === key,
  )
  const whereFilters = and(
    eq(events.projectId, projectId),
    eq(events.issueId, issueId),
    whenSome(options.environment, (env) => eq(events.environment, env)),
    whenSome(options.start, (start) => gte(events.timestamp, toDate(start))),
    whenSome(options.end, (end) => lt(events.timestamp, toDate(end))),
  )
  const customKey = Option.getOrElse(options.key, () => "")
  const tagKey = matchedColumns.length > 0 ? sql<string>`tag.key` : sql<string>`${customKey}`
  const tagValue = sql<string>`tag.value`
  const tagSource =
    matchedColumns.length > 0
      ? sql`lateral (values ${sql.join(
          matchedColumns.map(([key, column]) => sql`(${key}, ${sql.identifier(column)})`),
          sql`, `,
        )}) as tag(key, value)`
      : sql`lateral (values (${events.tags} ->> ${customKey})) as tag(value)`
  const aggregated = db.$with("aggregated").as(
    db
      .select({
        key: tagKey.as("key"),
        value: tagValue.as("value"),
        count: sql<number>`count(*)::int`.as("count"),
        maxTimestamp: sql<Date>`max(${events.timestamp})`
          .mapWith(events.timestamp)
          .as("max_timestamp"),
      })
      .from(events)
      .crossJoin(tagSource)
      .where(
        and(
          whereFilters,
          isNotNull(tagValue),
          whenSome(options.search, (term) => sql`strpos(lower(${tagValue}), lower(${term})) > 0`),
          matchedColumns.length > 0
            ? undefined
            : and(sql`jsonb_exists(${events.tags}, ${customKey})`, sql`${tagValue} <> ''`),
        ),
      )
      .groupBy(...(matchedColumns.length > 0 ? [tagKey, tagValue] : [tagValue])),
  )
  const ranked = db.$with("ranked").as(
    db
      .select({
        key: aggregated.key,
        value: aggregated.value,
        count: aggregated.count,
        maxTimestamp: aggregated.maxTimestamp,
        total:
          sql<number>`(sum(${aggregated.count}) over (partition by ${aggregated.key}))::double precision`.as(
            "total",
          ),
        valueRank:
          sql<number>`row_number() over (partition by ${aggregated.key} order by ${tagOrder(options.sort, aggregated)}, ${aggregated.value})`.as(
            "value_rank",
          ),
      })
      .from(aggregated),
  )
  const inPage = sql<boolean>`${ranked.valueRank} > ${options.offset} and ${ranked.valueRank} <= ${options.offset + options.limit}`
  const result = yield* db
    .with(aggregated, ranked)
    .select({
      key: ranked.key,
      value: ranked.value,
      count: ranked.count,
      maxTimestamp: ranked.maxTimestamp,
      total: ranked.total,
      inPage,
    })
    .from(ranked)
    .where(or(eq(ranked.valueRank, 1), inPage))
    .orderBy(tagOrder(options.sort, ranked), asc(ranked.key), asc(ranked.value))
    .pipe(atDatabase)
  const rows = yield* decodeRows(issueTagPageRowSchema)(result)
  const [totalRow] = yield* db
    .select({ value: count() })
    .from(events)
    .where(whereFilters)
    .pipe(atDatabase)
  const grouped = Array.groupBy(rows, (row) => row.key)
  return {
    tags: Object.entries(grouped).map(([key, items]) => ({
      key,
      total: items[0].total,
      values: items
        .filter((row) => row.inPage)
        .map((row) => ({
          value: row.value,
          count: row.count,
          last_seen: Math.floor(row.maxTimestamp.getTime() / 1000),
        })),
    })),
    total: totalRow?.value ?? 0,
  }
})
