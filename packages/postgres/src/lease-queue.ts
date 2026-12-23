import { UnavailableError } from "@watchpost/failure"
import { and, count, eq, inArray, lt, type SQL, sql } from "drizzle-orm"
import { integer, text, timestamp, uuid, type AnyPgColumn, type PgTable } from "drizzle-orm/pg-core"
import { Effect, Option } from "effect"

import { deleteInBatches } from "./batch.ts"
import { type Database, Db, type Queryable } from "./client.ts"
import { whenSome } from "./conditions.ts"
import { atDatabase } from "./failure.ts"

export const leaseQueueColumns = () => ({
  attempts: integer().notNull().default(0),
  availableAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  leaseToken: uuid(),
  leaseUntil: timestamp({ withTimezone: true }),
  lastError: text(),
})

export const deliveryLeaseColumns = () => ({
  ...leaseQueueColumns(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  deliveredAt: timestamp({ withTimezone: true }),
})

export type LeaseTable = PgTable & {
  readonly id: AnyPgColumn
  readonly state: AnyPgColumn
  readonly attempts: AnyPgColumn
  readonly availableAt: AnyPgColumn
  readonly leaseToken: AnyPgColumn
  readonly leaseUntil: AnyPgColumn
  readonly lastError: AnyPgColumn
}

export type LeaseHandle = {
  readonly id: string
  readonly token: string
}

export type LeaseClaimValues = {
  readonly state: "processing"
  readonly attempts: SQL
  readonly leaseToken: SQL
  readonly leaseUntil: SQL
}

const leaseOwned = (table: LeaseTable, lease: LeaseHandle) =>
  sql`${table.id} = ${lease.id} and ${table.leaseToken} = ${lease.token} and ${table.state} = 'processing'`

const claimLeaseCandidate = (
  db: Queryable,
  table: LeaseTable,
): Effect.Effect<Option.Option<string>, UnavailableError> =>
  db
    .select({ id: table.id })
    .from(table)
    .where(
      sql`(${table.state} = 'pending' and ${table.availableAt} <= now()) or (${table.state} = 'processing' and ${table.leaseUntil} <= now())`,
    )
    .orderBy(table.availableAt, table.id)
    .limit(1)
    .for("update", { skipLocked: true })
    .pipe(
      atDatabase,
      Effect.map((rows) => {
        const first = rows[0]
        return first === undefined ? Option.none() : Option.some(String(first.id))
      }),
    )

const leaseClaimSet = (table: LeaseTable, leaseSeconds: number): LeaseClaimValues => ({
  state: "processing",
  attempts: sql`${table.attempts} + 1`,
  leaseToken: sql`gen_random_uuid()`,
  leaseUntil: sql`now() + ${leaseSeconds} * interval '1 second'`,
})

export const claimLease = <Row>(
  db: Queryable,
  table: LeaseTable,
  leaseSeconds: number,
  claimRow: (
    id: string,
    values: LeaseClaimValues,
  ) => Effect.Effect<readonly Row[], UnavailableError>,
): Effect.Effect<Option.Option<Row>, UnavailableError> =>
  Effect.gen(function* () {
    const candidate = yield* claimLeaseCandidate(db, table)
    if (Option.isNone(candidate)) return Option.none()
    const [claimed] = yield* claimRow(candidate.value, leaseClaimSet(table, leaseSeconds))
    if (claimed === undefined) {
      return yield* new UnavailableError({ reason: "领取没有返回租约" })
    }
    return Option.some(claimed)
  })

export const LEASE_RESET_VALUES = {
  state: "pending" as const,
  attempts: 0,
  availableAt: sql`now()`,
  lastError: null,
  leaseToken: null,
  leaseUntil: null,
}

export type LeaseStateCount = {
  readonly state: string
  readonly count: number
}

export type DeliveryLeaseTable = LeaseTable & {
  readonly createdAt: AnyPgColumn
}

export const claimLeaseDecoded = <Row extends { readonly leaseToken: string | null }, Decoded, E>(
  database: Database["Service"],
  table: LeaseTable,
  leaseSeconds: number,
  claimRow: (
    db: Queryable,
    id: string,
    values: LeaseClaimValues,
  ) => Effect.Effect<readonly Row[], UnavailableError>,
  decode: (row: Row) => Effect.Effect<Decoded, E>,
): Effect.Effect<Option.Option<Decoded & { readonly token: string }>, UnavailableError | E> =>
  database.transaction(
    Effect.gen(function* () {
      const db = yield* Db
      const claimed = yield* claimLease(db, table, leaseSeconds, (id, values) =>
        claimRow(db, id, values),
      )
      if (Option.isNone(claimed)) return Option.none()
      const token = claimed.value.leaseToken
      if (token === null) return yield* new UnavailableError({ reason: "领取没有返回租约令牌" })
      return Option.some({
        ...(yield* decode(claimed.value)),
        token,
      })
    }),
  )

export const completeLease = (
  db: Queryable,
  table: LeaseTable,
  lease: LeaseHandle,
  doneState: string,
  extraSet?: SQL,
): Effect.Effect<boolean, UnavailableError> =>
  db
    .execute(
      sql`update ${table} set state = ${doneState}, lease_token = null, lease_until = null, last_error = null${extraSet === undefined ? sql`` : sql`, ${extraSet}`} where ${leaseOwned(table, lease)} and ${table.leaseUntil} > now()`,
    )
    .pipe(
      atDatabase,
      Effect.map((result) => (result.rowCount ?? 0) > 0),
    )

export const failLease = (
  db: Queryable,
  table: LeaseTable,
  lease: LeaseHandle,
  options: { readonly retryAfter: Option.Option<number>; readonly lastError: string },
): Effect.Effect<boolean, UnavailableError> => {
  const schedule = Option.match(options.retryAfter, {
    onNone: () => sql`state = 'failed', available_at = now()`,
    onSome: (seconds) =>
      sql`state = 'pending', available_at = now() + ${seconds} * interval '1 second'`,
  })
  return db
    .execute(
      sql`update ${table} set ${schedule}, lease_token = null, lease_until = null, last_error = ${options.lastError} where ${leaseOwned(table, lease)}`,
    )
    .pipe(
      atDatabase,
      Effect.map((result) => (result.rowCount ?? 0) > 0),
    )
}

export const exhaustLease = (
  db: Queryable,
  table: LeaseTable,
  lease: LeaseHandle,
): Effect.Effect<boolean, UnavailableError> =>
  db
    .execute(
      sql`update ${table} set state = 'failed', lease_token = null, lease_until = null where ${leaseOwned(table, lease)}`,
    )
    .pipe(
      atDatabase,
      Effect.map((result) => (result.rowCount ?? 0) > 0),
    )

export const leaseQueueStateCounts = (
  db: Queryable,
  table: LeaseTable,
): Effect.Effect<readonly LeaseStateCount[], UnavailableError> =>
  db
    .select({ state: sql<string>`${table.state}`, count: count() })
    .from(table)
    .groupBy(table.state)
    .pipe(atDatabase)

export const replayFailedLease = (
  db: Queryable,
  table: LeaseTable,
  id: Option.Option<string>,
  extraWhere?: SQL,
): Effect.Effect<number, UnavailableError> =>
  db
    .update(table)
    .set(LEASE_RESET_VALUES)
    .where(
      and(
        eq(table.state, "failed"),
        whenSome(id, (target) => eq(table.id, target)),
        extraWhere,
      ),
    )
    .pipe(
      atDatabase,
      Effect.map((result) => result.rowCount ?? 0),
    )

export const deliveryLeaseOps = <Row extends { readonly leaseToken: string | null }, Decoded, E>(
  database: Database["Service"],
  table: DeliveryLeaseTable,
  options: {
    readonly spanPrefix: string
    readonly claimRow: (
      db: Queryable,
      id: string,
      values: LeaseClaimValues,
    ) => Effect.Effect<readonly Row[], UnavailableError>
    readonly decode: (row: Row) => Effect.Effect<Decoded, E>
  },
) => ({
  claim: Effect.fn(`${options.spanPrefix}.claim`)(function* (leaseSeconds: number) {
    return yield* claimLeaseDecoded(database, table, leaseSeconds, options.claimRow, options.decode)
  }),
  complete: Effect.fn(`${options.spanPrefix}.complete`)(function* (delivery: LeaseHandle) {
    return yield* completeLease(yield* Db, table, delivery, "delivered", sql`delivered_at = now()`)
  }),
  fail: Effect.fn(`${options.spanPrefix}.fail`)(function* (
    delivery: LeaseHandle,
    failOptions: { readonly reason: string; readonly retryAfter: Option.Option<number> },
  ) {
    return yield* failLease(yield* Db, table, delivery, {
      retryAfter: failOptions.retryAfter,
      lastError: failOptions.reason,
    })
  }),
  exhaust: Effect.fn(`${options.spanPrefix}.exhaust`)(function* (delivery: LeaseHandle) {
    return yield* exhaustLease(yield* Db, table, delivery)
  }),
  prune: Effect.fn(`${options.spanPrefix}.prune`)(function* (before: Date, batchSize: number) {
    return yield* deleteInBatches(
      yield* Db,
      table,
      sql`${inArray(table.state, ["delivered", "failed"])} and ${lt(table.createdAt, before)}`,
      batchSize,
    )
  }),
})
