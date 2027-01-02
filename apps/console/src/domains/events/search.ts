import { Schema } from "effect"

import { resolveRangeWindow } from "#/shared/format.ts"
import {
  NonEmptyStringSchema,
  ProjectIdParamSchema,
  createSearchParser,
  searchParamWithDefault,
  type SearchPatch,
} from "#/shared/router/search.ts"

const EVENT_RANGES = ["24h", "14d", "all"] as const

export type EventsSearchPatch = SearchPatch<EventsSearch>

export const EVENTS_SEARCH_DEFAULTS = { range: "14d" } as const

const EventsSearchSchema = Schema.Struct({
  projectId: Schema.optionalKey(ProjectIdParamSchema),
  environment: Schema.optionalKey(NonEmptyStringSchema),
  release: Schema.optionalKey(NonEmptyStringSchema),
  range: searchParamWithDefault(Schema.Literals(EVENT_RANGES), EVENTS_SEARCH_DEFAULTS.range),
})

export const parseEventsSearch = createSearchParser(EventsSearchSchema)

export type EventsSearch = ReturnType<typeof parseEventsSearch>

export const eventsRangeStart = (range: EventsSearch["range"], now?: Date): number | undefined =>
  range === "all" ? undefined : resolveRangeWindow(range, undefined, undefined, now).start
