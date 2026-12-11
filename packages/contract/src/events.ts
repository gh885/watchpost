import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"
import { Authorization } from "./authorization.ts"
import { NextCursorSchema, PageLimitSchema } from "./pagination.ts"
import { CorruptData, NotFound, ServiceUnavailable } from "./problem.ts"
import {
  CursorSchema,
  EventIdSchema,
  EventSummarySchema,
  IssueIdSchema,
  ProjectIdSchema,
  RawEventSchema,
  StoredEventSchema,
  TimestampSchema,
} from "./vocabulary.ts"

const params = Schema.Struct({ projectId: ProjectIdSchema })
const detailParams = Schema.Struct({ projectId: ProjectIdSchema, eventId: EventIdSchema })

export const eventFilterFields = {
  environment: Schema.optionalKey(Schema.String),
  release: Schema.optionalKey(Schema.String),
  start: Schema.optionalKey(TimestampSchema),
  end: Schema.optionalKey(TimestampSchema),
}

export const validEventRange = Schema.makeFilter(
  (query: { readonly start?: number; readonly end?: number }) =>
    query.start === undefined || query.end === undefined || query.start <= query.end,
)

const query = Schema.Struct({
  ...eventFilterFields,
  limit: Schema.optionalKey(PageLimitSchema),
  cursor: Schema.optionalKey(CursorSchema),
  issueId: Schema.optionalKey(IssueIdSchema),
}).check(validEventRange)

export type ListEventsArgs = { readonly query: typeof query.Type }
export type GetEventArgs = { readonly params: typeof detailParams.Type }

export const eventsGroup = HttpApiGroup.make("events")
  .add(
    HttpApiEndpoint.get("listEvents", "/api/:projectId/events", {
      params,
      query,
      success: Schema.Struct({
        events: Schema.Array(EventSummarySchema),
        nextCursor: NextCursorSchema,
      }),
      error: [CorruptData, NotFound, ServiceUnavailable],
    }),
  )
  .add(
    HttpApiEndpoint.get("getEvent", "/api/:projectId/events/:eventId", {
      params: detailParams,
      success: StoredEventSchema,
      error: [CorruptData, NotFound, ServiceUnavailable],
    }),
  )
  .add(
    HttpApiEndpoint.get("getRawEvent", "/api/:projectId/events/:eventId/json", {
      params: detailParams,
      success: RawEventSchema,
      error: [CorruptData, NotFound, ServiceUnavailable],
    }),
  )
  .middleware(Authorization)
