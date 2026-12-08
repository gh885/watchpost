import { parseProjectId } from "#/domains/projects/search.ts"

const EVENT_RANGES = ["24h", "14d", "all"] as const

export type EventsSearch = {
  readonly projectId?: string
  readonly environment?: string
  readonly release?: string
  readonly range?: (typeof EVENT_RANGES)[number]
}

export type EventsSearchPatch = {
  readonly [K in keyof EventsSearch]?: EventsSearch[K] | undefined
}

export function parseEventsSearch(search: Record<string, unknown>): EventsSearch {
  const projectId = parseProjectId(search.projectId)
  const range = EVENT_RANGES.find((value) => value === search.range)
  return {
    ...(projectId === undefined ? {} : { projectId }),
    ...(typeof search.environment === "string" && search.environment !== ""
      ? { environment: search.environment }
      : {}),
    ...(typeof search.release === "string" && search.release !== ""
      ? { release: search.release }
      : {}),
    ...(range === undefined ? {} : { range }),
  }
}
