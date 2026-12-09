import { Option } from "effect"
import { parseProjectId } from "#/domains/projects/search.ts"

const ISSUE_STATUSES = ["unresolved", "resolved", "ignored", "all"] as const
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
const ISSUE_SORTS = ["events", "lastSeen", "age", "trends", "users"] as const

type IssueStatus = (typeof ISSUE_STATUSES)[number]
export type IssueFeedView = (typeof ISSUE_FEED_VIEWS)[number]

export type IssuesSearch = {
  readonly projectId?: string
  readonly status?: IssueStatus
  readonly view?: IssueFeedView
  readonly query?: string
  readonly range?: string
  readonly sort?: (typeof ISSUE_SORTS)[number]
  readonly trend?: "24h" | "14d" | "auto"
  readonly environment?: string
  readonly start?: number
  readonly end?: number
}

export type IssuesSearchPatch = {
  readonly [K in keyof IssuesSearch]?: IssuesSearch[K] | undefined
}

export type IssueDetailSearch = {
  readonly projectId?: string
  readonly environment?: string
  readonly range?: string
  readonly start?: number
  readonly end?: number
  readonly eventId?: string
}

export type IssueDetailSearchPatch = {
  readonly [K in keyof IssueDetailSearch]?: IssueDetailSearch[K] | undefined
}

const RANGE_PATTERN = /^[1-9]\d{0,2}[hdw]$/u
const EVENT_ID_PATTERN = /^[0-9a-f]{32}$/u

function parseRange(value: unknown): string | undefined {
  return typeof value === "string" && (value === "custom" || RANGE_PATTERN.test(value))
    ? value
    : undefined
}

function parseEnvironment(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined
}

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
  range: string | undefined,
  start: unknown,
  end: unknown,
): Option.Option<{ readonly start: number; readonly end: number }> {
  if (range !== "custom") return Option.none()
  return Option.flatMap(parseTimestamp(start), (started) =>
    Option.flatMap(parseTimestamp(end), (ended) =>
      started < ended ? Option.some({ start: started, end: ended }) : Option.none(),
    ),
  )
}

export function parseIssuesSearch(search: Record<string, unknown>): IssuesSearch {
  const projectId = parseProjectId(search.projectId)
  const status = ISSUE_STATUSES.find((value) => value === search.status)
  const view = ISSUE_FEED_VIEWS.find((value) => value === search.view)
  const range = parseRange(search.range)
  const sort = ISSUE_SORTS.find((value) => value === search.sort)
  const trend =
    search.trend === "24h" || search.trend === "14d" || search.trend === "auto"
      ? search.trend
      : undefined
  const environment = parseEnvironment(search.environment)
  const query = typeof search.query === "string" ? search.query : undefined
  const customWindow = parseCustomWindow(range, search.start, search.end)
  const result: { -readonly [K in keyof IssuesSearch]?: IssuesSearch[K] } = {}
  if (projectId !== undefined) result.projectId = projectId
  if (status !== undefined) result.status = status
  if (view !== undefined) result.view = view
  if (query !== undefined) result.query = query
  if (range !== undefined) result.range = range
  if (sort !== undefined) result.sort = sort
  if (trend !== undefined) result.trend = trend
  if (environment !== undefined) result.environment = environment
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
  const eventId =
    typeof search.eventId === "string" && EVENT_ID_PATTERN.test(search.eventId)
      ? search.eventId
      : undefined
  const result: { -readonly [K in keyof IssueDetailSearch]?: IssueDetailSearch[K] } = {}
  if (projectId !== undefined) result.projectId = projectId
  if (environment !== undefined) result.environment = environment
  if (range !== undefined) result.range = range
  if (eventId !== undefined) result.eventId = eventId
  if (Option.isSome(customWindow)) {
    result.start = customWindow.value.start
    result.end = customWindow.value.end
  }
  return result
}
