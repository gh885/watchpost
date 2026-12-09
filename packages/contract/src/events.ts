import { CursorSchema } from "@watchpost/model"
import {
  EventIdSchema,
  EventSchema,
  LocationSchema,
  RawEventSchema,
  TimestampSchema,
} from "@watchpost/events/interfaces"
import { IssueIdSchema } from "@watchpost/issues/model"
import { ProjectIdSchema } from "@watchpost/projects/model"

import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"
import { Authorization } from "./authorization.ts"
import { PAGE_LIMIT_MAX } from "./pagination.ts"
import { CorruptData, NotFound, ServiceUnavailable } from "./problem.ts"

export const EventSummarySchema = Schema.Struct({
  event_id: EventIdSchema,
  issue_id: IssueIdSchema,
  type: EventSchema.fields.type,
  level: Schema.OptionFromNullOr(EventSchema.fields.level),
  environment: Schema.OptionFromNullOr(Schema.String),
  release: Schema.OptionFromNullOr(Schema.String),
  timestamp: TimestampSchema,
  received_at: Schema.Finite,
  title: Schema.String,
  location: Schema.OptionFromNullOr(LocationSchema),
})

export const StoredEventSchema = Schema.Struct({
  event: EventSchema,
  raw: RawEventSchema,
  issue_id: IssueIdSchema,
  received_at: Schema.Finite,
  config_revision: Schema.Int,
  grouping: Schema.Struct({
    strategy: Schema.String,
    source: Schema.Literals(["default", "custom", "hybrid"]),
    components: Schema.Array(Schema.String),
    hash: Schema.String,
  }),
})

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
  limit: Schema.optionalKey(
    Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: PAGE_LIMIT_MAX })),
  ),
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
