import { CorruptError, UnavailableError, withCause } from "@watchpost/model"
import type { Queryable } from "@watchpost/postgres"
import { type EventId, type RawEvent, RawEventSchema } from "@watchpost/events/interfaces"
import { and, eq, inArray, sql } from "drizzle-orm"
import { Effect, Option, Schema } from "effect"
import { deflateSync, inflateSync } from "node:zlib"
import type { StoreError } from "../eventstore.ts"
import { eventNodes } from "./node-schema.ts"

const unavailable = (cause: unknown) => withCause(new UnavailableError(), cause)
const corrupt = (cause: unknown) => withCause(new CorruptError(), cause)

const jsonCodec = Schema.fromJsonString(RawEventSchema)

const encodeNode = Schema.encodeEffect(jsonCodec)

const decodeNode = Schema.decodeEffect(jsonCodec)

const encode = (raw: RawEvent) =>
  Effect.map(encodeNode(raw), (text) => deflateSync(Buffer.from(text, "utf8"))).pipe(
    Effect.mapError(corrupt),
  )

const decode = (data: Buffer): Effect.Effect<RawEvent, StoreError> =>
  Effect.try({
    try: () => inflateSync(data).toString("utf8"),
    catch: corrupt,
  }).pipe(Effect.flatMap((text) => decodeNode(text).pipe(Effect.mapError(corrupt))))

export const putNode = Effect.fn("eventstore.putNode")(function* (
  db: Queryable,
  entry: {
    readonly projectId: string
    readonly eventId: EventId
    readonly raw: RawEvent
    readonly receivedAt: Date
  },
) {
  const data = yield* encode(entry.raw)
  yield* db
    .insert(eventNodes)
    .values({
      projectId: entry.projectId,
      eventId: entry.eventId,
      data,
      receivedAt: entry.receivedAt,
    })
    .onConflictDoUpdate({
      target: [eventNodes.projectId, eventNodes.eventId],
      set: { data, receivedAt: entry.receivedAt },
    })
    .pipe(Effect.mapError(unavailable))
})

const getNodes = Effect.fn("eventstore.getNodes")(function* (
  db: Queryable,
  projectId: string,
  eventIds: readonly EventId[],
) {
  if (eventIds.length === 0) return new Map<string, RawEvent>()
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
  return new Map<string, RawEvent>(decoded)
})

export const getNode = Effect.fn("eventstore.getNode")(function* (
  db: Queryable,
  projectId: string,
  eventId: EventId,
) {
  const nodes = yield* getNodes(db, projectId, [eventId])
  return Option.fromUndefinedOr(nodes.get(eventId))
})

export const pruneNodes = Effect.fn("eventstore.pruneNodes")(function* (
  db: Queryable,
  before: Date,
  batchSize: number,
) {
  let removed = 0
  for (;;) {
    const result = yield* db
      .delete(eventNodes)
      .where(
        sql`ctid = any(array(select ctid from ${eventNodes} where ${eventNodes.receivedAt} < ${before} limit ${batchSize}))`,
      )
      .pipe(Effect.mapError(unavailable))
    const deleted = result.rowCount ?? 0
    removed += deleted
    if (deleted < batchSize) return removed
  }
})
