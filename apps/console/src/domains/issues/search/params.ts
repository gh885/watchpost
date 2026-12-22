import {
  IssueRangeSchema,
  IssueSortSchema,
  IssueTagSortSchema,
  IssueTrendRangeSchema,
  IssueViewStatusSchema,
  type SavedIssueView,
} from "@watchpost/contract"
import { Option, Schema } from "effect"

import type { IssueListFilters } from "#/domains/issues/queries.ts"
import { compact } from "#/shared/lib/object.ts"
import { isEventId } from "#/shared/router/params.ts"
import {
  NonEmptyStringSchema,
  ProjectIdParamSchema,
  TimestampParamSchema,
  createSearchParser,
  type SearchPatch,
} from "#/shared/router/search.ts"

const IssueFeedViewSchema = Schema.Literals([
  "feed",
  "errors",
  "metrics",
  "warnings",
  "feedback",
  "autofix",
  "recent",
  "views",
])

export type IssueFeedView = typeof IssueFeedViewSchema.Type

const issueBaseFields = {
  projectId: Schema.optionalKey(ProjectIdParamSchema),
  environment: Schema.optionalKey(NonEmptyStringSchema),
  range: Schema.optionalKey(IssueRangeSchema),
  start: Schema.optionalKey(TimestampParamSchema),
  end: Schema.optionalKey(TimestampParamSchema),
}

const IssuesSearchSchema = Schema.Struct({
  ...issueBaseFields,
  status: Schema.optionalKey(IssueViewStatusSchema),
  view: Schema.optionalKey(IssueFeedViewSchema),
  query: Schema.optionalKey(Schema.String),
  sort: Schema.optionalKey(IssueSortSchema),
  trend: Schema.optionalKey(IssueTrendRangeSchema),
  release: Schema.optionalKey(NonEmptyStringSchema),
})

export type IssuesSearch = typeof IssuesSearchSchema.Type
export type IssuesSearchPatch = SearchPatch<IssuesSearch>

const EventIdParamSchema = Schema.String.check(Schema.makeFilter(isEventId))

const IssueDetailSearchSchema = Schema.Struct({
  ...issueBaseFields,
  query: Schema.optionalKey(NonEmptyStringSchema),
  eventId: Schema.optionalKey(EventIdParamSchema),
  panel: Schema.optionalKey(Schema.Literals(["event", "events"])),
  drawer: Schema.optionalKey(Schema.Literal("distributions")),
  tagKey: Schema.optionalKey(NonEmptyStringSchema),
  tagSort: Schema.optionalKey(IssueTagSortSchema),
})

export type IssueDetailSearch = typeof IssueDetailSearchSchema.Type
export type IssueDetailSearchPatch = SearchPatch<IssueDetailSearch>

const decodeIssuesSearch = createSearchParser(IssuesSearchSchema)
const decodeIssueDetailSearch = createSearchParser(IssueDetailSearchSchema)

const withValidCustomRange = <
  T extends { readonly range?: string; readonly start?: number; readonly end?: number },
>(
  parsed: T,
): Omit<T, "start" | "end"> & { readonly start?: number; readonly end?: number } => {
  const { start, end, ...rest } = parsed
  return rest.range === "custom" && start !== undefined && end !== undefined && start < end
    ? { ...rest, start, end }
    : rest
}

export const parseIssuesSearch = (search: Record<string, unknown>): IssuesSearch =>
  withValidCustomRange(decodeIssuesSearch(search))

export const parseIssueDetailSearch = (search: Record<string, unknown>): IssueDetailSearch =>
  withValidCustomRange(decodeIssueDetailSearch(search))

export const savedViewSearch = (view: SavedIssueView): IssuesSearch =>
  parseIssuesSearch({
    projectId: view.project_id,
    query: view.query,
    sort: Option.getOrUndefined(view.sort),
    range: Option.getOrUndefined(view.range),
    environment: Option.getOrUndefined(view.environment),
    status: Option.getOrUndefined(view.status),
    view: Option.getOrElse(view.view, () => "feed"),
    trend: Option.getOrUndefined(view.trend),
    start: Option.getOrUndefined(view.start),
    end: Option.getOrUndefined(view.end),
  })

export function issueListFilters(
  search: IssuesSearch,
  query: string,
): { readonly range: string; readonly filters: IssueListFilters } {
  const level =
    search.view === "errors" ? "error" : search.view === "warnings" ? "warning" : undefined
  const environments = search.environment?.split(",").filter(Boolean) ?? []
  const range = search.range ?? "7d"
  const filters: IssueListFilters = compact({
    status: search.status === undefined || search.status === "all" ? undefined : search.status,
    search: query,
    level,
    environments: environments.length > 0 ? environments : undefined,
    release: search.release,
    sort: search.sort,
    trend: search.trend,
    range,
    start:
      search.range === "custom" && search.start !== undefined && search.end !== undefined
        ? search.start
        : undefined,
    end:
      search.range === "custom" && search.start !== undefined && search.end !== undefined
        ? search.end
        : undefined,
  })
  return { range, filters }
}
