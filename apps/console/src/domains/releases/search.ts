import { parseProjectId } from "#/domains/projects/search.ts"

export type ReleasesSearch = {
  readonly projectId?: string
  readonly query?: string
}

export function parseReleasesSearch(search: Record<string, unknown>): ReleasesSearch {
  const projectId = parseProjectId(search.projectId)
  return {
    ...(typeof search.query === "string" && search.query !== "" ? { query: search.query } : {}),
    ...(projectId === undefined ? {} : { projectId }),
  }
}

export type ReleaseDetailTab = "overview" | "commits" | "files"

export type ReleaseDetailSearch = {
  readonly tab?: ReleaseDetailTab
}

export function parseReleaseDetailSearch(search: Record<string, unknown>): ReleaseDetailSearch {
  return search.tab === "overview" || search.tab === "commits" || search.tab === "files"
    ? { tab: search.tab }
    : {}
}
