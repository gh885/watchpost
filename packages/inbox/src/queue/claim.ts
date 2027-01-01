import {
  CorruptError,
  type Failure,
  FailureSchema,
  toFailureRecord,
  UnavailableError,
} from "@watchpost/failure"
import { atDatabase, claimLeaseBatch, type LeaseTable, type Queryable } from "@watchpost/postgres"
import { eq } from "drizzle-orm"
import { Effect, Option, Schema } from "effect"

import type { IngestError } from "./ingest-queue.ts"

const encodeFailureRecord = Schema.encodeEffect(Schema.fromJsonString(FailureSchema))

export const encodeIngestFailure = (failure: Failure) =>
  encodeFailureRecord(toFailureRecord(failure))

export const claimDecodedBatch = <Row extends { readonly leaseToken: Option.Option<string> }, Out>(
  db: Queryable,
  table: LeaseTable,
  leaseSeconds: number,
  limit: number,
  decode: (raw: Record<string, unknown>) => Effect.Effect<Option.Option<Row>>,
  toDelivery: (row: Row, token: string, raw: Record<string, unknown>) => Out,
): Effect.Effect<readonly Out[], IngestError> =>
  Effect.gen(function* () {
    if (limit <= 0) return []
    for (;;) {
      const claimed = yield* claimLeaseBatch(db, table, leaseSeconds, limit)
      if (claimed.length === 0) return []
      const valid: Out[] = []
      for (const raw of claimed) {
        const decoded = yield* decode(raw)
        if (Option.isNone(decoded)) {
          const id = typeof raw.id === "string" ? raw.id : undefined
          if (id !== undefined) {
            const lastError = yield* encodeIngestFailure(
              new CorruptError({ reason: "PayloadDecodeFailed" }),
            ).pipe(atDatabase)
            yield* db
              .update(table)
              .set({ state: "failed", leaseToken: null, leaseUntil: null, lastError })
              .where(eq(table.id, id))
              .pipe(atDatabase)
          }
          continue
        }
        const row = decoded.value
        const token = yield* Effect.fromOption(
          row.leaseToken,
          () => new UnavailableError({ reason: "领取没有返回租约" }),
        )
        valid.push(toDelivery(row, token, raw))
      }
      if (valid.length > 0 || claimed.length < limit) return valid
    }
  })
