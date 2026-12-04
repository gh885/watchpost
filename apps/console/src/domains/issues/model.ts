const ISSUE_STATUSES = ["unresolved", "resolved", "ignored"] as const

type IssueStatus = (typeof ISSUE_STATUSES)[number]

function parseIssueStatus(value: unknown): IssueStatus | undefined {
  return ISSUE_STATUSES.find((status) => status === value)
}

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
  readonly status?: IssueStatus
  readonly view?: IssueFeedView
  readonly query?: string
  readonly sort?: "events" | "lastSeen"
  readonly range?: "24h" | "14d"
}

export function parseIssuesSearch(search: Record<string, unknown>): IssuesSearch {
  const status = parseIssueStatus(search.status)
  const view = ISSUE_FEED_VIEWS.find((value) => value === search.view)
  const query = typeof search.query === "string" ? search.query : undefined
  const sort = search.sort === "events" || search.sort === "lastSeen" ? search.sort : undefined
  const range = search.range === "24h" || search.range === "14d" ? search.range : undefined

  return {
    ...(status === undefined ? {} : { status }),
    ...(view === undefined ? {} : { view }),
    ...(query === undefined ? {} : { query }),
    ...(sort === undefined ? {} : { sort }),
    ...(range === undefined ? {} : { range }),
  }
}
