import { Db, atDatabase, decodeRows, toDate, whenSome } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { and, asc, count, desc, eq, gte, isNotNull, lt, sql, type SQLWrapper } from "drizzle-orm"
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

const tagOrder = (sort: IssueTagSort) => {
  const descending = sort.startsWith("-")
  const field = descending ? sort.slice(1) : sort
  const column =
    field === "value" ? sql`value` : field === "last_seen" ? sql`max_timestamp` : sql`count`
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
  const searchFilter = Option.match(options.search, {
    onNone: () => sql`true`,
    onSome: (term) => sql`strpos(lower(tag.value), lower(${term})) > 0`,
  })
  const aggregateQuery =
    matchedColumns.length > 0
      ? sql`
          select tag.key as key,
                 tag.value as value,
                 count(*)::int as count,
                 max(${events.timestamp}) as max_timestamp
          from ${events}
          cross join lateral (values ${sql.join(
            matchedColumns.map(([key, column]) => sql`(${key}, ${sql.identifier(column)})`),
            sql`, `,
          )}) as tag(key, value)
          where ${whereFilters}
            and tag.value is not null
            and ${searchFilter}
          group by tag.key, tag.value
        `
      : sql`
          select ${Option.getOrElse(options.key, () => "")} as key,
                 tag.value as value,
                 count(*)::int as count,
                 max(${events.timestamp}) as max_timestamp
          from ${events}
          cross join lateral (values (${events.tags} ->> ${Option.getOrElse(options.key, () => "")})) as tag(value)
          where ${whereFilters}
            and jsonb_exists(${events.tags}, ${Option.getOrElse(options.key, () => "")})
            and tag.value is not null
            and tag.value <> ''
            and ${searchFilter}
          group by tag.value
        `
  const inPage = sql`value_rank > ${options.offset} and value_rank <= ${options.offset + options.limit}`
  const result = yield* db
    .execute(sql`
      with aggregated as (${aggregateQuery}),
      ranked as (
        select *,
               (sum(count) over (partition by key))::double precision as total,
               row_number() over (partition by key order by ${tagOrder(options.sort)}, value) as value_rank
        from aggregated
      )
      select key, value, count, max_timestamp as "maxTimestamp", total, ${inPage} as "inPage"
      from ranked
      where value_rank = 1 or (${inPage})
      order by ${tagOrder(options.sort)}, key, value
    `)
    .pipe(atDatabase)
  const rows = yield* decodeRows(issueTagPageRowSchema)(result.rows)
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
