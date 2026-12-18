import { RawEventSchema } from "@watchpost/events/interfaces"
import { EventSummarySchema, StoredEventSchema } from "@watchpost/eventstore"
import { IssueIdSchema } from "@watchpost/issues"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

import { Authorization } from "../authorization.ts"
import { eventFilterFields, eventSearchFields, validEventRange } from "../schema/filters.ts"
import { pageQueryFields, paginated } from "../schema/pagination.ts"
import { EventParamsSchema, ProjectParamsSchema } from "../schema/params.ts"

const listEventsQuery = Schema.Struct({
  ...eventFilterFields,
  ...eventSearchFields,
  ...pageQueryFields,
  issueId: Schema.optionalKey(IssueIdSchema),
}).check(validEventRange)

export const eventsGroup = HttpApiGroup.make("events")
  .add(
    HttpApiEndpoint.get("listEvents", "/", {
      params: ProjectParamsSchema,
      query: listEventsQuery,
      success: paginated("events", EventSummarySchema),
    }),
    HttpApiEndpoint.get("getEvent", "/:eventId", {
      params: EventParamsSchema,
      success: StoredEventSchema,
    }),
    HttpApiEndpoint.get("getRawEvent", "/:eventId/json", {
      params: EventParamsSchema,
      success: RawEventSchema,
    }),
  )
  .prefix("/api/:projectId/events")
  .middleware(Authorization)
