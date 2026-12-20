export function splitIssueTitle(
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

export const formatIssueShortId = (projectSlug: string, issueId: string) =>
  `${projectSlug.toUpperCase()}-${issueId.slice(0, 8)}`

export const issueUrl = (origin: string, projectId: string, issueId: string) => {
  const url = new URL(`/issues/${issueId}`, origin)
  url.searchParams.set("projectId", projectId)
  return url.href
}
