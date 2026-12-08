import { EventSummarySchema, StoredEventSchema } from "@watchpost/eventstore/projection"
import {
  CursorSchema,
  EventIdSchema,
  IssueIdSchema,
  ProjectIdSchema,
  TimestampSchema,
} from "@watchpost/interfaces"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"
import { Authorization } from "./authorization.ts"
import { PAGE_LIMIT_MAX } from "./pagination.ts"
import { CorruptData, NotFound, ServiceUnavailable } from "./problem.ts"

const params = Schema.Struct({ projectId: ProjectIdSchema })
const detailParams = Schema.Struct({ projectId: ProjectIdSchema, eventId: EventIdSchema })
const query = Schema.Struct({
  limit: Schema.optionalKey(
    Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: PAGE_LIMIT_MAX })),
  ),
  cursor: Schema.optionalKey(CursorSchema),
  issueId: Schema.optionalKey(IssueIdSchema),
  environment: Schema.optionalKey(Schema.String),
  release: Schema.optionalKey(Schema.String),
  start: Schema.optionalKey(TimestampSchema),
  end: Schema.optionalKey(TimestampSchema),
}).check(Schema.makeFilter((q) => q.start === undefined || q.end === undefined || q.start <= q.end))

export type ListEventsArgs = { readonly query: typeof query.Type }
export type GetEventArgs = { readonly params: typeof detailParams.Type }

export const eventsGroup = HttpApiGroup.make("events")
  .add(
    HttpApiEndpoint.get("listEvents", "/api/:projectId/events", {
      params,
      query,
      success: Schema.Struct({
        events: Schema.Array(EventSummarySchema),
        nextCursor: Schema.OptionFromNullOr(CursorSchema),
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
  .middleware(Authorization)
