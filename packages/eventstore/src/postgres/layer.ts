import type { ProjectEvent } from "@watchpost/interfaces";
import { Effect, Layer } from "effect";
import { EventStore } from "../eventstore.ts";
import { insertEvent, recentEvents } from "./events.ts";
import { Db as Database } from "@watchpost/postgres";

export const postgres: Layer.Layer<EventStore> = Layer.effect(
  EventStore,
  Effect.succeed(
    EventStore.of({
      insert: Effect.fn("EventStore.insert")(function* (event: ProjectEvent, issueId: string) {
        const db = yield* Database;
        return yield* insertEvent(db, event, issueId);
      }),
      recent: Effect.fn("EventStore.recent")(function* (projectId: string, limit: number) {
        const db = yield* Database;
        return yield* recentEvents(db, projectId, limit);
      }),
    }),
  ),
);
