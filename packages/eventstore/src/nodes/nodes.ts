import { promisify } from "node:util"
import { deflate, inflate } from "node:zlib"

import { type EventId, type ProjectEvent, type RawEvent, RawEventSchema } from "@watchpost/events"
import { CorruptError } from "@watchpost/failure"
import { type Queryable, atDatabase, atDecode, decodeRow } from "@watchpost/postgres"
import { and, eq } from "drizzle-orm"
import { Effect, Option, Schema } from "effect"

import { eventNodes } from "./schema.ts"

const deflateAsync = promisify(deflate)
const inflateAsync = promisify(inflate)
const jsonCodec = Schema.fromJsonString(RawEventSchema)
const encodeNode = Schema.encodeEffect(jsonCodec)
const decodeNode = decodeRow(jsonCodec)

export const compressNode = Effect.fn("eventstore.compressNode")(function* (raw: RawEvent) {
  const text = yield* encodeNode(raw).pipe(atDecode)
  return yield* Effect.tryPromise({
    try: () => deflateAsync(Buffer.from(text, "utf8")),
    catch: () => new CorruptError({ reason: "事件正文压缩失败" }),
  })
})

export const putNode = Effect.fn("eventstore.putNode")(function* (
  db: Queryable,
  event: ProjectEvent,
  receivedAt: Date,
  compressed?: Uint8Array,
) {
  const data = compressed !== undefined ? Buffer.from(compressed) : yield* compressNode(event.raw)
  yield* db
    .insert(eventNodes)
    .values({ projectId: event.project_id, eventId: event.event.event_id, data, receivedAt })
    .onConflictDoUpdate({
      target: [eventNodes.projectId, eventNodes.eventId],
      set: { data, receivedAt },
    })
    .pipe(atDatabase)
})

export const getNode = Effect.fn("eventstore.getNode")(function* (
  db: Queryable,
  projectId: string,
  eventId: EventId,
) {
  const [row] = yield* db
    .select({ data: eventNodes.data })
    .from(eventNodes)
    .where(and(eq(eventNodes.projectId, projectId), eq(eventNodes.eventId, eventId)))
    .limit(1)
    .pipe(atDatabase)
  if (row === undefined) return Option.none<RawEvent>()
  const inflated = yield* Effect.tryPromise({
    try: () => inflateAsync(row.data),
    catch: () => new CorruptError({ reason: "事件正文解压失败" }),
  })
  return yield* Effect.asSome(decodeNode(inflated.toString("utf8")))
})
