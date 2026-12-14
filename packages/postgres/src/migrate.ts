import { DrizzlePostgresClient } from "drizzle-orm/postgres/client/effect/node"
import * as PostgresDrizzle from "drizzle-orm/postgres/effect"
import { migrate as runMigrations } from "drizzle-orm/postgres/effect/migrator"
import { Effect, Layer, type Redacted } from "effect"

const applyMigrations = Effect.fnUntraced(function* (options: {
  readonly migrationsFolder: string
  readonly migrationsTable: string
}) {
  const db = yield* PostgresDrizzle.makeWithDefaults()
  yield* runMigrations(db, {
    migrationsFolder: options.migrationsFolder,
    migrationsTable: options.migrationsTable,
  })
})

export const migrate = Effect.fn("postgres.migrate")(function* (options: {
  readonly url: Redacted.Redacted
  readonly migrationsFolder: string
  readonly migrationsTable?: string
}) {
  const clientLayer = Layer.orDie(DrizzlePostgresClient.layer({ url: options.url }))
  yield* Effect.scoped(
    Layer.build(clientLayer).pipe(
      Effect.flatMap((context) =>
        applyMigrations({
          migrationsFolder: options.migrationsFolder,
          migrationsTable: options.migrationsTable ?? "__drizzle_migrations",
        }).pipe(Effect.provideContext(context)),
      ),
    ),
  ).pipe(Effect.orDie)
})
