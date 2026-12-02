import type { Event, ProjectEvent } from "@watchpost/interfaces";
import { desc, eq } from "drizzle-orm";
import type * as PostgresDrizzle from "drizzle-orm/postgres/effect";
import { Effect } from "effect";
import { StoreError } from "../eventstore.ts";
import { decodeStoredEvent, events } from "./schema.ts";

type Database = Effect.Success<ReturnType<typeof PostgresDrizzle.makeWithDefaults>>;

const toUnavailable = (cause: unknown): StoreError =>
  new StoreError({ code: "Unavailable", cause });

export const insertEvent = (
  db: Database,
  event: ProjectEvent,
  issueId: string,
): Effect.Effect<void, StoreError> =>
  db
    .insert(events)
    .values({
      projectId: event.project_id,
      eventId: event.event.event_id,
      timestamp: new Date(event.event.timestamp * 1000),
      type: event.event.type,
      level: event.event.level ?? null,
      platform: event.event.platform ?? null,
      environment: event.event.environment ?? null,
      release: event.event.release ?? null,
      traceId: event.event.contexts?.trace?.trace_id ?? null,
      issueId,
      payload: event.event,
    })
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
      Effect.flatMap((rows) => Effect.forEach(rows, (row) => decodeStoredEvent(row.payload))),
    );
