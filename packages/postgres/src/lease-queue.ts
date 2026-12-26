import { UnavailableError } from "@watchpost/failure"
import { and, count, eq, getColumns, inArray, lt, type SQL, sql } from "drizzle-orm"
import { integer, text, timestamp, uuid, type AnyPgColumn, type PgTable } from "drizzle-orm/pg-core"
import { Effect, Option } from "effect"

import { deleteInBatches } from "./batch.ts"
import { Db, type Queryable } from "./client.ts"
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

const leaseOwned = (table: LeaseTable, lease: LeaseHandle) =>
  sql`${table.id} = ${lease.id} and ${table.leaseToken} = ${lease.token} and ${table.state} = 'processing'`

const returningColumns = (table: PgTable) =>
  sql.join(
    Object.entries(getColumns(table)).map(([key, col]) => sql`${col} as ${sql.identifier(key)}`),
    sql`, `,
  )

export const claimLeaseBatch = (
  db: Queryable,
  table: LeaseTable,
  leaseSeconds: number,
  limit: number,
): Effect.Effect<readonly Record<string, unknown>[], UnavailableError> => {
  if (limit <= 0) return Effect.succeed([])
  return db
    .execute(
      sql`with pending as (
        select ${table.id} as id, ${table.availableAt} as available_at
        from ${table}
        where ${table.state} = 'pending' and ${table.availableAt} <= now()
        order by ${table.availableAt}, ${table.id}
        limit ${limit}
        for update skip locked
      ),
      expired as (
        select ${table.id} as id, ${table.availableAt} as available_at
        from ${table}
        where ${table.state} = 'processing' and ${table.leaseUntil} <= now()
        order by ${table.leaseUntil}, ${table.id}
        limit ${limit}
        for update skip locked
      ),
      candidates as (
        select id from (
          select id, available_at from pending
          union all
          select id, available_at from expired
        ) combined
        order by available_at, id
        limit ${limit}
      )
      update ${table}
      set
        state = 'processing',
        attempts = ${table.attempts} + 1,
        lease_token = gen_random_uuid(),
        lease_until = now() + ${leaseSeconds} * interval '1 second'
      from candidates
      where ${table.id} = candidates.id
      returning ${returningColumns(table)}`,
    )
    .pipe(
      atDatabase,
      Effect.map((result) => result.rows),
    )
}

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

export const claimLeaseBatchDecoded = <Decoded, E>(
  db: Queryable,
  table: LeaseTable,
  leaseSeconds: number,
  limit: number,
  decode: (row: unknown) => Effect.Effect<Decoded, E>,
): Effect.Effect<readonly (Decoded & { readonly token: string })[], UnavailableError | E> =>
  Effect.gen(function* () {
    const rows = yield* claimLeaseBatch(db, table, leaseSeconds, limit)
    return yield* Effect.forEach(
      rows,
      (row): Effect.Effect<Decoded & { readonly token: string }, UnavailableError | E> => {
        const token = row.leaseToken
        if (typeof token !== "string") {
          return Effect.fail(new UnavailableError({ reason: "领取没有返回租约令牌" }))
        }
        return Effect.map(decode(row), (decoded) => ({ ...decoded, token }))
      },
      { concurrency: 1 },
    )
  })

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

export const deleteLease = (
  db: Queryable,
  table: LeaseTable,
  lease: LeaseHandle,
): Effect.Effect<boolean, UnavailableError> =>
  db
    .execute(
      sql`delete from ${table} where ${leaseOwned(table, lease)} and ${table.leaseUntil} > now()`,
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

export const lockEventLink = (
  db: Queryable,
  projectId: string,
  eventId: string,
): Effect.Effect<void, UnavailableError> =>
  db
    .execute(sql`select pg_advisory_xact_lock(hashtextextended(${`${projectId}:${eventId}`}, 0))`)
    .pipe(atDatabase, Effect.asVoid)

export const deliveryLeaseOps = <Decoded, E>(
  db: Queryable,
  table: DeliveryLeaseTable,
  options: {
    readonly spanPrefix: string
    readonly decode: (row: unknown) => Effect.Effect<Decoded, E>
  },
) => ({
  claim: Effect.fn(`${options.spanPrefix}.claim`)(function* (leaseSeconds: number, limit?: number) {
    return yield* claimLeaseBatchDecoded(db, table, leaseSeconds, limit ?? 1, options.decode)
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
