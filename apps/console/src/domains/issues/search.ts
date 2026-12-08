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

function parseTimestamp(value: unknown): number | undefined {
  const time =
    typeof value === "number"
      ? value
      : typeof value === "string" && value !== ""
        ? Number(value)
        : Number.NaN
  return Number.isFinite(time) && time > 0 ? Math.floor(time) : undefined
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
  const parsedStart = parseTimestamp(search.start)
  const parsedEnd = parseTimestamp(search.end)
  const customWindow =
    range === "custom" &&
    parsedStart !== undefined &&
    parsedEnd !== undefined &&
    parsedStart < parsedEnd
      ? { start: parsedStart, end: parsedEnd }
      : undefined
  return {
    ...(projectId === undefined ? {} : { projectId }),
    ...(status === undefined ? {} : { status }),
    ...(view === undefined ? {} : { view }),
    ...(typeof search.query === "string" ? { query: search.query } : {}),
    ...(range === undefined ? {} : { range }),
    ...(sort === undefined ? {} : { sort }),
    ...(trend === undefined ? {} : { trend }),
    ...(environment === undefined ? {} : { environment }),
    ...(customWindow === undefined ? {} : customWindow),
  }
}
