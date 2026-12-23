import { UnavailableError } from "@watchpost/failure"
import { type SQL, sql } from "drizzle-orm"
import { integer, text, timestamp, uuid, type AnyPgColumn, type PgTable } from "drizzle-orm/pg-core"
import { Effect, Option } from "effect"

import { type Database, Db, type Queryable } from "./client.ts"
import { atDatabase } from "./failure.ts"

export const leaseQueueColumns = () => ({
  attempts: integer().notNull().default(0),
  availableAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  leaseToken: uuid(),
  leaseUntil: timestamp({ withTimezone: true }),
  lastError: text(),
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
      return Option.some({
        ...(yield* decode(claimed.value)),
        token: claimed.value.leaseToken ?? "",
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
