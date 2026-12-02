import { EventStore } from "@watchpost/eventstore";
import { describe } from "@watchpost/eventtypes";
import type { Event } from "@watchpost/interfaces";
import { Effect } from "effect";
import { EventStoreUnavailable, eventsLimit } from "./api.ts";

const toSummary = (event: Event) => {
  const { title, location } = describe(event);

  return {
    event_id: event.event_id,
    type: event.type,
    level: event.level,
    environment: event.environment,
    timestamp: event.timestamp,
    title,
    location,
  };
};

export const listRecentEvents = Effect.fn("api.listRecentEvents")(function* ({
  params,
  query,
}: {
  readonly params: { readonly projectId: string };
  readonly query: { readonly limit?: number | undefined };
}) {
  const store = yield* EventStore;
  const events = yield* store.recent(params.projectId, query.limit ?? eventsLimit.default).pipe(
    Effect.mapError(
      (error) =>
        new EventStoreUnavailable({
          detail: error.code === "Corrupt" ? "存储的事件无法解码" : "事件存储不可用",
        }),
    ),
  );

  return { events: events.map(toSummary) };
});
