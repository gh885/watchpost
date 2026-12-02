import type { Db } from "@watchpost/postgres";
import type { Event, ProjectEvent } from "@watchpost/interfaces";
import { Context, type Effect, Schema } from "effect";

const StoreErrorCodeSchema = Schema.Literals(["Unavailable", "Corrupt", "Duplicate"]);

export class StoreError extends Schema.TaggedError<StoreError, { readonly brand: unique symbol }>()(
  "StoreError",
  {
    code: StoreErrorCodeSchema,
    cause: Schema.Defect(),
  },
) {}

export const isDuplicate = (error: unknown): boolean =>
  error instanceof StoreError && error.code === "Duplicate";

/** @effect-expect-leaking Db */
export class EventStore extends Context.Service<
  EventStore,
  {
    readonly insert: (event: ProjectEvent, issueId: string) => Effect.Effect<void, StoreError, Db>;
    readonly recent: (
      projectId: string,
      limit: number,
    ) => Effect.Effect<ReadonlyArray<Event>, StoreError, Db>;
  }
>()("watchpost/eventstore/EventStore") {}
