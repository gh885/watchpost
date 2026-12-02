import type { ProjectEvent } from "@watchpost/interfaces";
import * as PostgresDrizzle from "drizzle-orm/postgres/effect";
import { Effect, Layer, type Redacted } from "effect";
import { EventStore } from "../eventstore.ts";
import { insertEvent, recentEvents } from "./events.ts";

export const postgres = (options: {
  readonly url: Redacted.Redacted<string>;
}): Layer.Layer<EventStore> =>
  Layer.effect(
    EventStore,
    Effect.gen(function* () {
      const db = yield* PostgresDrizzle.makeWithDefaults();

      const insert = Effect.fn("EventStore.insert")((event: ProjectEvent, issueId: string) =>
        insertEvent(db, event, issueId),
      );
      const recent = Effect.fn("EventStore.recent")((projectId: string, limit: number) =>
        recentEvents(db, projectId, limit),
      );

      return EventStore.of({ insert, recent });
    }).pipe(Effect.orDie),
  ).pipe(
    Layer.provide(Layer.orDie(PostgresDrizzle.DrizzlePostgresClient.layer({ url: options.url }))),
  );
