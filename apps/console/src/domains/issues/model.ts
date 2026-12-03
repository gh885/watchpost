const ISSUE_STATUSES = ["unresolved", "resolved", "ignored"] as const

export type IssueStatus = (typeof ISSUE_STATUSES)[number]

function parseIssueStatus(value: unknown): IssueStatus | undefined {
  return ISSUE_STATUSES.find((status) => status === value)
}

export type IssuesSearch = {
  readonly status?: IssueStatus
}

export function parseIssuesSearch(search: Record<string, unknown>): IssuesSearch {
  const status = parseIssueStatus(search.status)

  return status === undefined ? {} : { status }
}
