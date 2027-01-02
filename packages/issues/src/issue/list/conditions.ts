import {
  compileSearchExpression,
  msCursorBefore,
  msTruncated,
  type Queryable,
  toDate,
  whenSome,
} from "@watchpost/postgres"
import { and, eq, exists, sql, type SQL, type SQLWrapper } from "drizzle-orm"
import { Option } from "effect"

import type { ListOptions } from "../issue-store.ts"
import { groupReleases, issues } from "../schema.ts"
import { issueSearchText } from "../search-text.ts"
import type { IssueSearchNode } from "../search/parse.ts"
import { buildFlags } from "./insights.ts"
import type { IssueMetrics } from "./metrics.ts"
import { buildCondition, type ConditionContext } from "./search-conditions.ts"

export const issueConditions = ({
  db,
  options,
  parsed,
  metrics,
  hasEnvironmentSearch,
  startDate,
  referenceDate,
  sortMetric,
  sortTimestamp,
}: {
  readonly db: Queryable
  readonly options: ListOptions
  readonly parsed: { readonly expression: IssueSearchNode | null }
  readonly metrics: IssueMetrics
  readonly hasEnvironmentSearch: boolean
  readonly startDate: Date
  readonly referenceDate: Date
  readonly sortMetric: SQL | undefined
  readonly sortTimestamp: SQLWrapper
}): readonly (SQL | undefined)[] => {
  const haystack = issueSearchText(issues)
  const flags = buildFlags({ db, metrics, startDate, referenceDate })
  const context: ConditionContext = {
    db,
    metrics,
    startDate,
    referenceDate,
    haystack,
    flags,
  }
  const scopeRequired =
    !hasEnvironmentSearch && (options.environments.length > 0 || Option.isSome(options.end))
  return [
    whenSome(options.status, (status) => eq(issues.status, status)),
    whenSome(options.level, (level) => eq(issues.level, level)),
    scopeRequired ? metrics.matchesScope(options.environments) : undefined,
    whenSome(options.releaseId, (releaseId) =>
      exists(
        db
          .select({ value: sql`1` })
          .from(groupReleases)
          .where(and(eq(groupReleases.issueId, issues.id), eq(groupReleases.releaseId, releaseId))),
      ),
    ),
    whenSome(options.start, (start) => sql`${issues.lastSeen} >= ${toDate(start)}`),
    parsed.expression === null
      ? undefined
      : compileSearchExpression(parsed.expression, (condition) =>
          buildCondition(context, condition),
        ),
    whenSome(options.cursor, (cursor) =>
      sortMetric !== undefined
        ? sql`(${sortMetric}, ${msTruncated(sortTimestamp)}, ${issues.id}) < (${cursor.count ?? 0}, ${new Date(cursor.timestamp)}, ${cursor.id}::uuid)`
        : msCursorBefore(sortTimestamp, issues.id, cursor.timestamp, cursor.id),
    ),
  ]
}
