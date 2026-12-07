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
const ISSUE_RANGES = ["24h", "14d"] as const

type IssueStatus = (typeof ISSUE_STATUSES)[number]
export type IssueFeedView = (typeof ISSUE_FEED_VIEWS)[number]

export type IssuesSearch = {
  readonly projectId?: string
  readonly status?: IssueStatus
  readonly view?: IssueFeedView
  readonly query?: string
  readonly range?: (typeof ISSUE_RANGES)[number]
  readonly sort?: "events" | "lastSeen"
  readonly environment?: "production" | "staging"
}

export function parseIssuesSearch(search: Record<string, unknown>): IssuesSearch {
  const projectId = parseProjectId(search.projectId)
  const status = ISSUE_STATUSES.find((value) => value === search.status)
  const view = ISSUE_FEED_VIEWS.find((value) => value === search.view)
  const range = ISSUE_RANGES.find((value) => value === search.range)
  const sort = search.sort === "events" || search.sort === "lastSeen" ? search.sort : undefined
  const environment =
    search.environment === "production" || search.environment === "staging"
      ? search.environment
      : undefined
  return {
    ...(projectId === undefined ? {} : { projectId }),
    ...(status === undefined ? {} : { status }),
    ...(view === undefined ? {} : { view }),
    ...(typeof search.query === "string" ? { query: search.query } : {}),
    ...(range === undefined ? {} : { range }),
    ...(sort === undefined ? {} : { sort }),
    ...(environment === undefined ? {} : { environment }),
  }
}
