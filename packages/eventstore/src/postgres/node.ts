import type { Queryable } from "@watchpost/postgres"
import { type EventId, type RawEvent, RawEventSchema } from "@watchpost/events/interfaces"
import type { ProjectId } from "@watchpost/projects/model"
import { and, eq, inArray, lt } from "drizzle-orm"
import { Effect, Option, Schema } from "effect"
import { deflateSync, inflateSync } from "node:zlib"
import { StoreError } from "../eventstore.ts"
import { eventNodes } from "./node-schema.ts"

const unavailable = (cause: unknown) => new StoreError({ code: "Unavailable", cause })
const corrupt = (cause: unknown) => new StoreError({ code: "Corrupt", cause })

const jsonCodec = Schema.fromJsonString(RawEventSchema)

const encodeNode = Schema.encodeEffect(jsonCodec)

const decodeNode = Schema.decodeEffect(jsonCodec)

const encode = (raw: RawEvent) =>
  Effect.map(encodeNode(raw), (text) => deflateSync(Buffer.from(text, "utf8"))).pipe(
    Effect.mapError(corrupt),
  )

const decode = (data: Buffer): Effect.Effect<RawEvent, StoreError> =>
  decodeNode(inflateSync(data).toString("utf8")).pipe(Effect.mapError(corrupt))

export const putNode = Effect.fn("eventstore.putNode")(function* (
  db: Queryable,
  entry: {
    readonly projectId: ProjectId
    readonly eventId: EventId
    readonly raw: RawEvent
    readonly timestamp: Date
  },
) {
  const data = yield* encode(entry.raw)
  yield* db
    .insert(eventNodes)
    .values({
      projectId: entry.projectId,
      eventId: entry.eventId,
      data,
      timestamp: entry.timestamp,
    })
    .onConflictDoUpdate({
      target: [eventNodes.projectId, eventNodes.eventId],
      set: { data, timestamp: entry.timestamp },
    })
    .pipe(Effect.mapError(unavailable))
})

const getNodes = Effect.fn("eventstore.getNodes")(function* (
  db: Queryable,
  projectId: ProjectId,
  eventIds: readonly EventId[],
) {
  if (eventIds.length === 0) return new Map<EventId, RawEvent>()
  const rows = yield* db
    .select({ eventId: eventNodes.eventId, data: eventNodes.data })
    .from(eventNodes)
    .where(and(eq(eventNodes.projectId, projectId), inArray(eventNodes.eventId, [...eventIds])))
    .pipe(Effect.mapError(unavailable))
  const decoded = yield* Effect.forEach(
    rows,
    (row) => Effect.map(decode(row.data), (raw) => [row.eventId, raw] as const),
    { concurrency: 1 },
  )
  return new Map<EventId, RawEvent>(decoded)
})

export const getNode = Effect.fn("eventstore.getNode")(function* (
  db: Queryable,
  projectId: ProjectId,
  eventId: EventId,
) {
  const nodes = yield* getNodes(db, projectId, [eventId])
  return Option.fromUndefinedOr(nodes.get(eventId))
})

export const pruneNodes = Effect.fn("eventstore.pruneNodes")(function* (
  db: Queryable,
  before: Date,
) {
  const removed = yield* db
    .delete(eventNodes)
    .where(lt(eventNodes.timestamp, before))
    .returning({ eventId: eventNodes.eventId })
    .pipe(Effect.mapError(unavailable))
  return removed.length
})
