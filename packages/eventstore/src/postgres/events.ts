import type { Event, ProjectEvent } from "@watchpost/interfaces";
import type { Queryable } from "@watchpost/postgres";
import { desc, eq } from "drizzle-orm";
import { Effect } from "effect";
import { StoreError } from "../eventstore.ts";
import { decodeStoredEvent, events } from "./schema.ts";

const toUnavailable = (cause: unknown): StoreError =>
  new StoreError({ code: "Unavailable", cause });

export const insertEvent = (
  db: Queryable,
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
    .returning({ id: events.id })
    .pipe(
      Effect.mapError(toUnavailable),
      Effect.flatMap((rows) =>
        rows.length > 0
          ? Effect.void
          : Effect.fail(new StoreError({ code: "Duplicate", cause: event.event.event_id })),
      ),
    );

export const recentEvents = (
  db: Queryable,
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
