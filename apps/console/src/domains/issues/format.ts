import type { Issue } from "@watchpost/contract"
import { Option } from "effect"

function splitIssueTitle(
  title: string,
  fallbackHeading?: string,
): { readonly heading: string; readonly message: string | undefined } {
  const sep = title.indexOf(": ")
  if (sep < 0)
    return fallbackHeading === undefined
      ? { heading: title, message: undefined }
      : { heading: fallbackHeading, message: title }
  return { heading: title.slice(0, sep), message: title.slice(sep + 2) }
}

export function splitIssueHeading(issue: Issue): {
  readonly heading: string
  readonly message: string | undefined
} {
  if (issue.issue_category === "performance") {
    return { heading: issue.title, message: Option.getOrUndefined(issue.subtitle) }
  }
  return splitIssueTitle(issue.title, issue.type)
}

export const formatIssueShortId = (projectSlug: string, issueId: string) =>
  `${projectSlug.toUpperCase()}-${issueId.slice(0, 8)}`

export const issueUrl = (origin: string, projectId: string, issueId: string) => {
  const url = new URL(`/issues/${issueId}`, origin)
  url.searchParams.set("projectId", projectId)
  return url.href
}
