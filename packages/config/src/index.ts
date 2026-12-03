import { Config, Effect, type Redacted } from "effect"
import type { FileSystem } from "effect/FileSystem"
import { secret } from "./secret.ts"

export { secret } from "./secret.ts"

export const databaseUrl: Effect.Effect<
  Redacted.Redacted<string>,
  Config.ConfigError,
  FileSystem
> = secret("DATABASE_URL")

export const logLevel = Config.LogLevel("LOG_LEVEL").pipe(Config.withDefault("Info"))

export const port = (fallback: number) => Config.Port("PORT").pipe(Config.withDefault(fallback))
