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
