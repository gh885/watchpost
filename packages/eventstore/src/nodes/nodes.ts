import { promisify } from "node:util"
import { deflate, inflate } from "node:zlib"

import { type ProjectEvent, type RawEvent, RawEventSchema } from "@watchpost/events"
import { CorruptError } from "@watchpost/failure"
import { type Queryable, atDatabase, atDecode, decodeRow } from "@watchpost/postgres"
import { sql, type SQL } from "drizzle-orm"
import { Effect, Schema } from "effect"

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
  condition: SQL = sql`true`,
) {
  const data = compressed !== undefined ? Buffer.from(compressed) : yield* compressNode(event.raw)
  const result = yield* db
    .execute(
      sql`insert into ${eventNodes} (project_id, event_id, data, received_at)
        select ${event.project_id}, ${event.event.event_id}, ${data}, ${receivedAt}
        where ${condition}
        on conflict (project_id, event_id) do nothing`,
    )
    .pipe(atDatabase)
  return result.rowCount === 1
})

export const decompressNode = Effect.fn("eventstore.decompressNode")(function* (data: Uint8Array) {
  const inflated = yield* Effect.tryPromise({
    try: () => inflateAsync(data),
    catch: () => new CorruptError({ reason: "事件正文解压失败" }),
  })
  return yield* decodeNode(inflated.toString("utf8"))
})
