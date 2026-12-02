import { EventSchema, type Event, type ProjectEvent } from "@watchpost/interfaces";
import { Effect, Schema } from "effect";
import { StoreError } from "../eventstore.ts";

const decodeEvent = Schema.decodeUnknownEffect(EventSchema);

export const toRow = ({ project_id, event }: ProjectEvent) => ({
  projectId: project_id,
  eventId: event.event_id,
  timestamp: new Date(event.timestamp * 1000),
  type: event.type,
  level: event.level ?? null,
  platform: event.platform ?? null,
  environment: event.environment ?? null,
  release: event.release ?? null,
  traceId: event.contexts?.trace?.trace_id ?? null,
  payload: event,
});

export const fromRow = (row: { readonly payload: Event }): Effect.Effect<Event, StoreError> =>
  decodeEvent(row.payload).pipe(
    Effect.mapError((issue) => new StoreError({ code: "Corrupt", cause: issue })),
  );
