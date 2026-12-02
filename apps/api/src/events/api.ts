import { EventSchema } from "@watchpost/interfaces";
import { LocationSchema } from "@watchpost/issues";
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

const defaultLimit = 50;
const maxLimit = 200;

const EventSummarySchema = Schema.Struct({
  event_id: EventSchema.fields.event_id,
  type: EventSchema.fields.type,
  level: EventSchema.fields.level,
  environment: EventSchema.fields.environment,
  timestamp: EventSchema.fields.timestamp,
  title: Schema.String,
  location: Schema.optional(LocationSchema),
});

export class EventStoreUnavailable extends Schema.TaggedError<
  EventStoreUnavailable,
  { readonly brand: unique symbol }
>()("EventStoreUnavailable", { detail: Schema.String }, { httpApiStatus: 503 }) {}

const params = Schema.Struct({ projectId: Schema.String });
const query = Schema.Struct({
  limit: Schema.optional(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: maxLimit }))),
});

export type RecentEventsArgs = {
  readonly params: typeof params.Type;
  readonly query: typeof query.Type;
};

export const eventsGroup = HttpApiGroup.make("events").add(
  HttpApiEndpoint.get("recentEvents", "/api/:projectId/events", {
    params,
    query,
    success: Schema.Struct({ events: Schema.Array(EventSummarySchema) }),
    error: [EventStoreUnavailable],
  }),
);

export const eventsLimit = {
  default: defaultLimit,
  max: maxLimit,
};
