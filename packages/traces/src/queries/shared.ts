import { toDate, whenSome } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { and, eq, gte, inArray, isNotNull, lt, notInArray, sql, type SQL } from "drizzle-orm"
import { Option } from "effect"

import { DEFAULT_APDEX_THRESHOLD_MS, NON_FAILURE_STATUSES } from "../metrics.ts"
import type { TraceWindowFilters } from "../service.ts"
import { spans } from "../tables.ts"

const TOLERATED_LIMIT_MS = DEFAULT_APDEX_THRESHOLD_MS * 4

export const durationMsSql = sql<number>`extract(epoch from (${spans.endTimestamp} - ${spans.startTimestamp})) * 1000.0`

export const transactionNameSql = sql<string>`coalesce(${spans.description}, '<unlabeled transaction>')`

export const failureConditionSql = and(
  isNotNull(spans.status),
  notInArray(spans.status, [...NON_FAILURE_STATUSES]),
)

export const apdexSatisfiedSql = sql`${durationMsSql} <= ${DEFAULT_APDEX_THRESHOLD_MS}`

export const apdexToleratedSql = sql`${durationMsSql} > ${DEFAULT_APDEX_THRESHOLD_MS} and ${durationMsSql} <= ${TOLERATED_LIMIT_MS}`

export const miserableUserSql = sql`${spans.userKey} is not null and ${durationMsSql} > ${TOLERATED_LIMIT_MS}`

const escapeLike = (value: string): string =>
  value.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_")

export const textSearchSql = (query: Option.Option<string>): SQL | undefined =>
  whenSome(query, (value) => {
    const trimmed = value.trim()
    if (trimmed === "") return undefined
    const pattern = `%${escapeLike(trimmed)}%`
    return sql`(${spans.description} ilike ${pattern} escape '\\' or ${spans.op} ilike ${pattern} escape '\\')`
  })

export const projectIdsCondition = (projectIds: readonly ProjectId[]): SQL => {
  const [first, ...rest] = projectIds
  return first !== undefined && rest.length === 0
    ? eq(spans.projectId, first)
    : inArray(spans.projectId, [...projectIds])
}

export const windowConditions = (
  projectId: ProjectId | readonly ProjectId[],
  filters: TraceWindowFilters,
  onlyTransactions: boolean,
) => [
  typeof projectId === "string" ? eq(spans.projectId, projectId) : projectIdsCondition(projectId),
  onlyTransactions ? eq(spans.isTransaction, true) : undefined,
  gte(spans.startTimestamp, toDate(filters.start)),
  lt(spans.startTimestamp, toDate(filters.end)),
  whenSome(filters.environment, (environment) => eq(spans.environment, environment)),
  whenSome(filters.release, (release) => eq(spans.release, release)),
  whenSome(filters.op, (op) => eq(spans.op, op)),
]

export const sliceOffsetPage = <Row>(
  rows: readonly Row[],
  limit: number,
  offset: number,
): { readonly items: readonly Row[]; readonly nextOffset: Option.Option<number> } => {
  const hasMore = rows.length > limit
  return {
    items: hasMore ? rows.slice(0, limit) : rows,
    nextOffset: hasMore ? Option.some(offset + limit) : Option.none(),
  }
}
