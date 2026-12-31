import type { Failure } from "@watchpost/failure"
import {
  Db,
  TxDb,
  atDatabase,
  deleteLease,
  exhaustLease,
  failLease,
  type LeaseHandle,
  type LeaseTable,
} from "@watchpost/postgres"
import { Effect, type Option } from "effect"

import { claimDecodedBatch, encodeIngestFailure } from "./claim.ts"
import type { IngestError } from "./service.ts"

export type IngestFailOptions = {
  readonly retryAfter: Option.Option<number>
  readonly failure: Failure
}

export const ingestClaim = <Row extends { readonly leaseToken: Option.Option<string> }, Out>(
  table: LeaseTable,
  leaseSeconds: number,
  limit: number,
  decode: (raw: Record<string, unknown>) => Effect.Effect<Option.Option<Row>>,
  toDelivery: (row: Row, token: string, raw: Record<string, unknown>) => Out,
): Effect.Effect<readonly Out[], IngestError, Db> =>
  Effect.gen(function* () {
    return yield* claimDecodedBatch(yield* Db, table, leaseSeconds, limit, decode, toDelivery)
  })

export const ingestComplete = (
  table: LeaseTable,
  delivery: LeaseHandle,
): Effect.Effect<boolean, IngestError, TxDb> =>
  Effect.gen(function* () {
    return yield* deleteLease(yield* TxDb, table, delivery)
  })

export const ingestFail = (
  table: LeaseTable,
  delivery: LeaseHandle,
  options: IngestFailOptions,
): Effect.Effect<boolean, IngestError, Db> =>
  Effect.gen(function* () {
    const lastError = yield* encodeIngestFailure(options.failure).pipe(atDatabase)
    return yield* failLease(yield* Db, table, delivery, {
      retryAfter: options.retryAfter,
      lastError,
    })
  })

export const ingestExhaust = (
  table: LeaseTable,
  delivery: LeaseHandle,
): Effect.Effect<boolean, IngestError, Db> =>
  Effect.gen(function* () {
    return yield* exhaustLease(yield* Db, table, delivery)
  })
