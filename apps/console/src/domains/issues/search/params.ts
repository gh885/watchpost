import {
  EventIdSchema,
  IssueRangeSchema,
  IssueSortSchema,
  IssueTagSortSchema,
  IssueTrendRangeSchema,
  IssueViewStatusSchema,
  type SavedIssueView,
} from "@watchpost/contract"
import { Option, Schema } from "effect"

import type { IssueListFilters } from "#/domains/issues/queries.ts"
import { compact } from "#/shared/object.ts"
import {
  NonEmptyStringSchema,
  ProjectIdParamSchema,
  TimestampParamSchema,
  createSearchParser,
  searchParamWithDefault,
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

export const ISSUES_SEARCH_DEFAULTS = {
  view: "feed",
  trend: "auto",
  status: "all",
  range: "7d",
} as const

export const ISSUE_DETAIL_SEARCH_DEFAULTS = {
  panel: "event",
  tagSort: "-count",
} as const

const issueBaseFields = {
  projectId: Schema.optionalKey(ProjectIdParamSchema),
  environment: Schema.optionalKey(NonEmptyStringSchema),
  range: Schema.optionalKey(IssueRangeSchema),
  start: Schema.optionalKey(TimestampParamSchema),
  end: Schema.optionalKey(TimestampParamSchema),
}

const IssuesSearchSchema = Schema.Struct({
  ...issueBaseFields,
  status: searchParamWithDefault(IssueViewStatusSchema, ISSUES_SEARCH_DEFAULTS.status),
  view: searchParamWithDefault(IssueFeedViewSchema, ISSUES_SEARCH_DEFAULTS.view),
  query: Schema.optionalKey(Schema.String),
  sort: Schema.optionalKey(IssueSortSchema),
  trend: searchParamWithDefault(IssueTrendRangeSchema, ISSUES_SEARCH_DEFAULTS.trend),
  release: Schema.optionalKey(NonEmptyStringSchema),
  range: searchParamWithDefault(IssueRangeSchema, ISSUES_SEARCH_DEFAULTS.range),
})

const IssueDetailSearchSchema = Schema.Struct({
  ...issueBaseFields,
  query: Schema.optionalKey(NonEmptyStringSchema),
  eventId: Schema.optionalKey(EventIdSchema),
  panel: searchParamWithDefault(
    Schema.Literals(["event", "events", "attachments", "feedback"]),
    ISSUE_DETAIL_SEARCH_DEFAULTS.panel,
  ),
  drawer: Schema.optionalKey(Schema.Literal("distributions")),
  tagKey: Schema.optionalKey(NonEmptyStringSchema),
  tagSort: searchParamWithDefault(IssueTagSortSchema, ISSUE_DETAIL_SEARCH_DEFAULTS.tagSort),
})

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

export const parseIssuesSearch = createSearchParser(IssuesSearchSchema, {
  transform: withValidCustomRange,
})
export const parseIssueDetailSearch = createSearchParser(IssueDetailSearchSchema, {
  transform: withValidCustomRange,
})

export type IssuesSearch = ReturnType<typeof parseIssuesSearch>
export type IssuesSearchPatch = SearchPatch<IssuesSearch>
export type IssueDetailSearch = ReturnType<typeof parseIssueDetailSearch>
export type IssueDetailSearchPatch = SearchPatch<IssueDetailSearch>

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

export function issueListFilters(search: IssuesSearch, query: string): IssueListFilters {
  let level: IssueListFilters["level"]
  if (search.view === "errors") level = "error"
  if (search.view === "warnings") level = "warning"
  const environments = search.environment?.split(",").filter(Boolean) ?? []
  const range =
    search.range === "custom" && (search.start === undefined || search.end === undefined)
      ? undefined
      : search.range
  return compact({
    status: search.status === "all" ? undefined : search.status,
    search: query,
    level,
    environments: environments.length > 0 ? environments : undefined,
    release: search.release,
    sort: search.sort,
    trend: search.trend,
    range: range ?? ISSUES_SEARCH_DEFAULTS.range,
    start: search.start,
    end: search.end,
  })
}
