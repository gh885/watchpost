import { CorruptError, NotFoundError, UnavailableError } from "@watchpost/failure"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

import { Authorization } from "../authorization.ts"
import { eventFilterFields, validEventRange } from "../schema/filters.ts"
import { NextCursorSchema, PageLimitSchema } from "../schema/pagination.ts"
import { EventParamsSchema, ProjectParamsSchema } from "../schema/params.ts"
import {
  CursorSchema,
  EventSummarySchema,
  IssueIdSchema,
  RawEventSchema,
  StoredEventSchema,
} from "../schema/vocabulary.ts"

const listEventsQuery = Schema.Struct({
  ...eventFilterFields,
  limit: Schema.optionalKey(PageLimitSchema),
  cursor: Schema.optionalKey(CursorSchema),
  issueId: Schema.optionalKey(IssueIdSchema),
}).check(validEventRange)

const errors = [CorruptError, NotFoundError, UnavailableError]

const listEventsEndpoint = HttpApiEndpoint.get("listEvents", "/api/:projectId/events", {
  params: ProjectParamsSchema,
  query: listEventsQuery,
  success: Schema.Struct({
    events: Schema.Array(EventSummarySchema),
    nextCursor: NextCursorSchema,
  }),
  error: errors,
})

const getEventEndpoint = HttpApiEndpoint.get("getEvent", "/api/:projectId/events/:eventId", {
  params: EventParamsSchema,
  success: StoredEventSchema,
  error: errors,
})

const getRawEventEndpoint = HttpApiEndpoint.get(
  "getRawEvent",
  "/api/:projectId/events/:eventId/json",
  {
    params: EventParamsSchema,
    success: RawEventSchema,
    error: errors,
  },
)

export const eventsGroup = HttpApiGroup.make("events")
  .add(listEventsEndpoint, getEventEndpoint, getRawEventEndpoint)
  .middleware(Authorization)

export type ListEventsArgs = {
  readonly query: HttpApiEndpoint.Query<typeof listEventsEndpoint>["Type"]
}

export type GetEventArgs = {
  readonly params: HttpApiEndpoint.Params<typeof getEventEndpoint>["Type"]
}
