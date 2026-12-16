import { parseProjectId } from "#/domains/projects/search.ts"

const EVENT_RANGES = ["24h", "14d", "all"] as const

export type EventsSearch = {
  readonly projectId?: string
  readonly environment?: string
  readonly release?: string
  readonly range?: (typeof EVENT_RANGES)[number]
}

export type EventsSearchPatch = { readonly [K in keyof EventsSearch]?: EventsSearch[K] | undefined }

const nonEmpty = (v: unknown) => (typeof v === "string" && v !== "" ? v : undefined)

export function parseEventsSearch(search: Record<string, unknown>): EventsSearch {
  const projectId = parseProjectId(search.projectId)
  const environment = nonEmpty(search.environment)
  const release = nonEmpty(search.release)
  const range = EVENT_RANGES.find((v) => v === search.range)
  return {
    ...(projectId === undefined ? {} : { projectId }),
    ...(environment === undefined ? {} : { environment }),
    ...(release === undefined ? {} : { release }),
    ...(range === undefined ? {} : { range }),
  }
}
