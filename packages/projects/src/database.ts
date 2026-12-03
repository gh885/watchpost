import { databaseUrl } from "@watchpost/config"
import { type Database, type Db, live } from "@watchpost/postgres"
import { Effect, Layer } from "effect"
import type { FileSystem } from "effect/FileSystem"

export const database: Layer.Layer<Db | Database, never, FileSystem> = Layer.unwrap(
  Effect.map(databaseUrl, (url) => live({ url })),
).pipe(Layer.orDie)
