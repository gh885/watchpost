import type { UnavailableError } from "@watchpost/failure"
import { DrizzlePostgresClient } from "drizzle-orm/postgres/client/effect/node"
import * as PostgresDrizzle from "drizzle-orm/postgres/effect"
import { Context, Effect, Layer, type Redacted } from "effect"

import { atDatabase, type DatabaseFault, isDatabaseFault } from "./failure.ts"

export type Connection = Effect.Success<ReturnType<typeof PostgresDrizzle.makeWithDefaults>>

export type Queryable = Pick<Connection, "insert" | "select" | "update" | "delete" | "execute">

export class Db extends Context.Service<Db, Queryable>()("watchpost/postgres/Db") {}

export class Database extends Context.Service<
  Database,
  {
    readonly transaction: <A, E, R>(
      body: Effect.Effect<A, E | DatabaseFault, Db | R>,
    ) => Effect.Effect<A, Exclude<E, DatabaseFault> | UnavailableError, Exclude<R, Db>>
  }
>()("watchpost/postgres/Database") {}

const snakeCase = (name: string) => name.replace(/[A-Z]/gu, (char) => `_${char.toLowerCase()}`)

const camelCase = (name: string) =>
  name.replace(/_([a-z])/gu, (_, char: string) => char.toUpperCase())

export const live = (options: {
  readonly url: Redacted.Redacted
  readonly maxConnections?: number
}) =>
  Layer.effectContext(
    Effect.gen(function* () {
      const connection = yield* PostgresDrizzle.makeWithDefaults().pipe(Effect.orDie)
      const database = Database.of({
        transaction: (body) =>
          connection
            .transaction((tx) => Effect.provideService(body, Db, tx))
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
          transformQueryNames: snakeCase,
          transformResultNames: camelCase,
        }),
      ),
    ),
  )
