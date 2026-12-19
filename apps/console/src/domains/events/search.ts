import { Schema } from "effect"

import {
  NonEmptyStringSchema,
  ProjectIdParamSchema,
  createSearchParser,
  type SearchPatch,
} from "#/shared/router/search.ts"

const EVENT_RANGES = ["24h", "14d", "all"] as const

const EventsSearchSchema = Schema.Struct({
  projectId: Schema.optionalKey(ProjectIdParamSchema),
  environment: Schema.optionalKey(NonEmptyStringSchema),
  release: Schema.optionalKey(NonEmptyStringSchema),
  range: Schema.optionalKey(Schema.Literals(EVENT_RANGES)),
})

export type EventsSearch = typeof EventsSearchSchema.Type
export type EventsSearchPatch = SearchPatch<EventsSearch>

export const parseEventsSearch = createSearchParser(EventsSearchSchema)
