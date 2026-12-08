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

function parseTimestamp(value: unknown): Option.Option<number> {
  const time =
    typeof value === "number"
      ? value
      : typeof value === "string" && value !== ""
        ? Number(value)
        : Number.NaN
  return Number.isFinite(time) && time > 0 ? Option.some(Math.floor(time)) : Option.none()
}

export function parseIssuesSearch(search: Record<string, unknown>): IssuesSearch {
  const projectId = parseProjectId(search.projectId)
  const status = ISSUE_STATUSES.find((value) => value === search.status)
  const view = ISSUE_FEED_VIEWS.find((value) => value === search.view)
  const range =
    typeof search.range === "string" &&
    (search.range === "custom" || /^[1-9]\d{0,2}[hdw]$/.test(search.range))
      ? search.range
      : undefined
  const sort = ISSUE_SORTS.find((value) => value === search.sort)
  const trend =
    search.trend === "24h" || search.trend === "14d" || search.trend === "auto"
      ? search.trend
      : undefined
  const environment =
    typeof search.environment === "string" && search.environment !== ""
      ? search.environment
      : undefined
  const query = typeof search.query === "string" ? search.query : undefined
  const parsedStart = parseTimestamp(search.start)
  const parsedEnd = parseTimestamp(search.end)
  const customWindow =
    range === "custom"
      ? Option.flatMap(parsedStart, (start) =>
          Option.flatMap(parsedEnd, (end) =>
            start < end ? Option.some({ start, end }) : Option.none(),
          ),
        )
      : Option.none()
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
