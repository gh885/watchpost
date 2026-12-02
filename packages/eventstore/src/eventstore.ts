import type { Event, ProjectEvent } from "@watchpost/interfaces";
import { Context, type Effect, Schema } from "effect";

const StoreErrorCodeSchema = Schema.Literals(["Unavailable", "Corrupt"]);

export class StoreError extends Schema.TaggedError<StoreError, { readonly brand: unique symbol }>()(
  "StoreError",
  {
    code: StoreErrorCodeSchema,
    cause: Schema.Defect(),
  },
) {}

export class EventStore extends Context.Service<
  EventStore,
  {
    readonly insert: (event: ProjectEvent, issueId: string) => Effect.Effect<void, StoreError>;
    readonly recent: (
      projectId: string,
      limit: number,
    ) => Effect.Effect<ReadonlyArray<Event>, StoreError>;
  }
>()("watchpost/eventstore/EventStore") {}
