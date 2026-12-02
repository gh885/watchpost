import { EventTypeSchema, LevelSchema } from "@watchpost/interfaces";
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

const defaultLimit = 50;
const maxLimit = 200;

const EventSummarySchema = Schema.Struct({
  event_id: Schema.String,
  type: EventTypeSchema,
  level: Schema.optional(LevelSchema),
  environment: Schema.optional(Schema.String),
  timestamp: Schema.Finite,
  title: Schema.String,
  location: Schema.optional(
    Schema.Struct({
      filename: Schema.optional(Schema.String),
      function: Schema.optional(Schema.String),
      lineno: Schema.optional(Schema.Int),
    }),
  ),
});

export class EventStoreUnavailable extends Schema.TaggedError<
  EventStoreUnavailable,
  { readonly brand: unique symbol }
>()("EventStoreUnavailable", { detail: Schema.String }, { httpApiStatus: 503 }) {}

export const eventsGroup = HttpApiGroup.make("events").add(
  HttpApiEndpoint.get("recentEvents", "/api/:projectId/events", {
    params: Schema.Struct({ projectId: Schema.String }),
    query: Schema.Struct({
      limit: Schema.optional(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: maxLimit }))),
    }),
    success: Schema.Struct({ events: Schema.Array(EventSummarySchema) }),
    error: [EventStoreUnavailable],
  }),
);

export const eventsLimit = {
  default: defaultLimit,
  max: maxLimit,
};
