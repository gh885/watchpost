import type { Event, ProjectEvent } from "@watchpost/interfaces";
import { desc, eq } from "drizzle-orm";
import type * as PostgresDrizzle from "drizzle-orm/postgres/effect";
import { Effect } from "effect";
import { StoreError } from "../eventstore.ts";
import { fromRow, toRow } from "./rows.ts";
import { events } from "./schema.ts";

type Database = Effect.Success<ReturnType<typeof PostgresDrizzle.makeWithDefaults>>;

const toUnavailable = (cause: unknown): StoreError =>
  new StoreError({ code: "Unavailable", cause });

export const insertEvent = (db: Database, event: ProjectEvent): Effect.Effect<void, StoreError> =>
  db
    .insert(events)
    .values(toRow(event))
    .onConflictDoNothing()
    .pipe(Effect.asVoid, Effect.mapError(toUnavailable));

export const recentEvents = (
  db: Database,
  projectId: string,
  limit: number,
): Effect.Effect<ReadonlyArray<Event>, StoreError> =>
  db
    .select({ payload: events.payload })
    .from(events)
    .where(eq(events.projectId, projectId))
    .orderBy(desc(events.receivedAt))
    .limit(limit)
    .pipe(
      Effect.mapError(toUnavailable),
      Effect.flatMap((rows) => Effect.forEach(rows, fromRow)),
    );
