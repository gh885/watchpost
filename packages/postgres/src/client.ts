import * as PostgresDrizzle from "drizzle-orm/postgres/effect"
import { Context, Effect, Layer, type Redacted } from "effect"
import type { SqlError } from "effect/sql/SqlError"

export type Connection = Effect.Success<ReturnType<typeof PostgresDrizzle.makeWithDefaults>>

export type Queryable = Pick<Connection, "insert" | "select" | "update" | "delete">

export class Db extends Context.Service<Db, Queryable>()("watchpost/postgres/Db") {}

export class Database extends Context.Service<
  Database,
  {
    readonly transaction: <A, E, R>(
      body: Effect.Effect<A, E, Db | R>,
    ) => Effect.Effect<A, E | SqlError, Exclude<R, Db>>
  }
>()("watchpost/postgres/Database") {}

export const live = (options: {
  readonly url: Redacted.Redacted<string>
}): Layer.Layer<Db | Database> =>
  Layer.effectContext(
    Effect.gen(function* () {
      const connection = yield* PostgresDrizzle.makeWithDefaults().pipe(Effect.orDie)
      const database = Database.of({
        transaction: (body) => connection.transaction((tx) => Effect.provideService(body, Db, tx)),
      })
      return Context.add(Context.make(Db, connection), Database, database)
    }),
  ).pipe(
    Layer.provide(Layer.orDie(PostgresDrizzle.DrizzlePostgresClient.layer({ url: options.url }))),
  )
