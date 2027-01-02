import { UnavailableError } from "@watchpost/failure"
import { sql } from "drizzle-orm"
import { DrizzlePostgresClient } from "drizzle-orm/postgres/client/effect/node"
import * as PostgresDrizzle from "drizzle-orm/postgres/effect"
import { Context, Duration, Effect, Layer, type Redacted, String as Str } from "effect"

import { atDatabase, type DatabaseFault, isDatabaseFault } from "./failure.ts"

const PING_TIMEOUT = Duration.seconds(2)

export type Connection = Effect.Success<ReturnType<typeof PostgresDrizzle.makeWithDefaults>>

export type Queryable = Pick<
  Connection,
  "insert" | "select" | "update" | "delete" | "execute" | "$with" | "with"
>

export class Db extends Context.Service<Db, Queryable>()("watchpost/postgres/Db") {}

export class TxDb extends Context.Service<TxDb, Queryable>()("watchpost/postgres/TxDb") {}

export class Database extends Context.Service<
  Database,
  {
    readonly ping: Effect.Effect<void, UnavailableError>
    readonly transaction: <A, E, R>(
      body: Effect.Effect<A, E | DatabaseFault, TxDb | Db | R>,
    ) => Effect.Effect<A, Exclude<E, DatabaseFault> | UnavailableError, Exclude<R, TxDb | Db>>
  }
>()("watchpost/postgres/Database") {}

export const readSnapshot = <A, E>(body: Effect.Effect<A, E, Db>) =>
  Effect.flatMap(Database, (database) =>
    database.transaction(
      Effect.gen(function* () {
        const db = yield* Db
        yield* db
          .execute(sql`set transaction isolation level repeatable read read only`)
          .pipe(atDatabase)
        return yield* body
      }),
    ),
  )

export const live = (options: {
  readonly url: Redacted.Redacted
  readonly maxConnections?: number
}) =>
  Layer.effectContext(
    Effect.gen(function* () {
      const connection = yield* PostgresDrizzle.makeWithDefaults().pipe(Effect.orDie)
      const database = Database.of({
        ping: connection.execute(sql`select 1`).pipe(
          atDatabase,
          Effect.timeoutOrElse({
            duration: PING_TIMEOUT,
            orElse: () =>
              Effect.fail(new UnavailableError({ detail: "数据库连接超时", reason: "Timeout" })),
          }),
          Effect.asVoid,
        ),
        transaction: (body) =>
          connection
            .transaction((tx) => Effect.provide(body, Context.add(Context.make(Db, tx), TxDb, tx)))
            .pipe(
              Effect.catchIf(
                isDatabaseFault,
                (error) => Effect.fail(error).pipe(atDatabase),
                (error) => Effect.fail(error),
              ),
            ),
      })
      return Context.add(Context.make(Db, connection), Database, database)
    }),
  ).pipe(
    Layer.provideMerge(
      Layer.orDie(
        DrizzlePostgresClient.layer({
          url: options.url,
          maxConnections: options.maxConnections,
          transformQueryNames: Str.camelToSnake,
          transformResultNames: Str.snakeToCamel,
        }),
      ),
    ),
  )
