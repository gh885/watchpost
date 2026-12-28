import type { MigrationConfig } from "drizzle-orm/migrator"
import { DrizzlePostgresClient } from "drizzle-orm/postgres/client/effect/node"
import * as PostgresDrizzle from "drizzle-orm/postgres/effect"
import { migrate as runMigrations } from "drizzle-orm/postgres/effect/migrator"
import { Effect, Layer, type Redacted } from "effect"

const applyMigrations = Effect.fnUntraced(function* (
  options: Readonly<Required<Pick<MigrationConfig, "migrationsFolder" | "migrationsTable">>>,
) {
  const db = yield* PostgresDrizzle.makeWithDefaults()
  yield* runMigrations(db, options)
})

export const migrate = Effect.fn("postgres.migrate")(function* (
  options: Readonly<Pick<MigrationConfig, "migrationsFolder" | "migrationsTable">> & {
    readonly url: Redacted.Redacted
  },
) {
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
