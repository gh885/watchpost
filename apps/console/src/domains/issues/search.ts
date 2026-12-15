import {
  EventIdSchema,
  IssueRangeSchema,
  IssueSortSchema,
  IssueTagSortSchema,
  IssueTrendRangeSchema,
  IssueViewStatusSchema,
  type IssueRange,
  type IssueSort,
  type IssueTagSort,
  type IssueTrendRange,
  type IssueViewStatus,
} from "@watchpost/contract"
import { Option, Schema } from "effect"

import { parseProjectId } from "#/domains/projects/search.ts"

const ISSUE_FEED_VIEWS = [
  "feed",
  "errors",
  "metrics",
  "warnings",
  "feedback",
  "autofix",
  "recent",
  "views",
] as const

export type IssueFeedView = (typeof ISSUE_FEED_VIEWS)[number]

export type IssuesSearch = {
  readonly projectId?: string
  readonly status?: IssueViewStatus
  readonly view?: IssueFeedView
  readonly query?: string
  readonly range?: IssueRange
  readonly sort?: IssueSort
  readonly trend?: IssueTrendRange
  readonly environment?: string
  readonly release?: string
  readonly start?: number
  readonly end?: number
}

export type IssuesSearchPatch = {
  readonly [K in keyof IssuesSearch]?: IssuesSearch[K] | undefined
}

export type IssueDetailPanel = "event" | "events"

export type IssueDetailSearch = {
  readonly projectId?: string
  readonly environment?: string
  readonly range?: IssueRange
  readonly start?: number
  readonly end?: number
  readonly eventId?: string
  readonly panel?: IssueDetailPanel
  readonly drawer?: "distributions"
  readonly tagKey?: string
  readonly tagSort?: IssueTagSort
}

export type IssueDetailSearchPatch = {
  readonly [K in keyof IssueDetailSearch]?: IssueDetailSearch[K] | undefined
}

const parseStatus = Schema.decodeUnknownOption(IssueViewStatusSchema)
const parseSort = Schema.decodeUnknownOption(IssueSortSchema)
const parseTrend = Schema.decodeUnknownOption(IssueTrendRangeSchema)
const parseRange = Schema.decodeUnknownOption(IssueRangeSchema)
const parseTagSortValue = Schema.decodeUnknownOption(IssueTagSortSchema)
const parseEventId = Schema.decodeUnknownOption(EventIdSchema)

const parseEnvironment = (value: unknown): string | undefined =>
  typeof value === "string" && value !== "" ? value : undefined

const parseTagSort = (value: unknown): IssueTagSort | undefined =>
  Option.getOrUndefined(parseTagSortValue(value))

function parseTimestamp(value: unknown): Option.Option<number> {
  const time =
    typeof value === "number"
      ? value
      : typeof value === "string" && value !== ""
        ? Number(value)
        : Number.NaN
  return Number.isFinite(time) && time > 0 ? Option.some(Math.floor(time)) : Option.none()
}

function parseCustomWindow(
  range: Option.Option<IssueRange>,
  start: unknown,
  end: unknown,
): Option.Option<{ readonly start: number; readonly end: number }> {
  return Option.flatMap(
    Option.filter(range, (value) => value === "custom"),
    () =>
      Option.all([parseTimestamp(start), parseTimestamp(end)]).pipe(
        Option.filter(([started, ended]) => started < ended),
        Option.map(([started, ended]) => ({ start: started, end: ended })),
      ),
  )
}

export function parseIssuesSearch(search: Record<string, unknown>): IssuesSearch {
  const projectId = parseProjectId(search.projectId)
  const status = parseStatus(search.status)
  const view = ISSUE_FEED_VIEWS.find((value) => value === search.view)
  const range = parseRange(search.range)
  const sort = parseSort(search.sort)
  const trend = parseTrend(search.trend)
  const environment = parseEnvironment(search.environment)
  const release =
    typeof search.release === "string" && search.release !== "" ? search.release : undefined
  const query = typeof search.query === "string" ? search.query : undefined
  const customWindow = parseCustomWindow(range, search.start, search.end)
  const result: { -readonly [K in keyof IssuesSearch]?: IssuesSearch[K] } = {}
  if (projectId !== undefined) result.projectId = projectId
  if (Option.isSome(status)) result.status = status.value
  if (view !== undefined) result.view = view
  if (query !== undefined) result.query = query
  if (Option.isSome(range)) result.range = range.value
  if (Option.isSome(sort)) result.sort = sort.value
  if (Option.isSome(trend)) result.trend = trend.value
  if (environment !== undefined) result.environment = environment
  if (release !== undefined) result.release = release
  if (Option.isSome(customWindow)) {
    result.start = customWindow.value.start
    result.end = customWindow.value.end
  }
  return result
}

export function parseIssueDetailSearch(search: Record<string, unknown>): IssueDetailSearch {
  const projectId = parseProjectId(search.projectId)
  const environment = parseEnvironment(search.environment)
  const range = parseRange(search.range)
  const customWindow = parseCustomWindow(range, search.start, search.end)
  const eventId = parseEventId(search.eventId)
  const panel: IssueDetailPanel | undefined = search.panel === "events" ? "events" : undefined
  const drawer: "distributions" | undefined =
    search.drawer === "distributions" ? "distributions" : undefined
  const tagKey = parseEnvironment(search.tagKey)
  const tagSort = parseTagSort(search.tagSort)
  const result: { -readonly [K in keyof IssueDetailSearch]?: IssueDetailSearch[K] } = {}
  if (projectId !== undefined) result.projectId = projectId
  if (environment !== undefined) result.environment = environment
  if (Option.isSome(range)) result.range = range.value
  if (Option.isSome(eventId)) result.eventId = eventId.value
  if (panel !== undefined) result.panel = panel
  if (drawer !== undefined) result.drawer = drawer
  if (tagKey !== undefined) result.tagKey = tagKey
  if (tagSort !== undefined) result.tagSort = tagSort
  if (Option.isSome(customWindow)) {
    result.start = customWindow.value.start
    result.end = customWindow.value.end
  }
  return result
}
