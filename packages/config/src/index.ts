import { Config, Effect, type FileSystem, Option, type Redacted, Schema } from "effect"

import { secret } from "./secret.ts"

export { secret } from "./secret.ts"

export const databaseUrl: Effect.Effect<
  Redacted.Redacted,
  Config.ConfigError,
  FileSystem.FileSystem
> = secret("DATABASE_URL")

export const authSecret: Effect.Effect<
  Redacted.Redacted,
  Config.ConfigError,
  FileSystem.FileSystem
> = secret("AUTH_SECRET")

export const authBaseUrl = Config.String("AUTH_BASE_URL").pipe(
  Config.withDefault("http://localhost:4401"),
)

export const authConsoleUrl = Config.String("AUTH_CONSOLE_URL").pipe(
  Config.withDefault("http://localhost:4600"),
)

export const eventRetentionDays = Config.schema(
  Schema.Int.check(Schema.isGreaterThan(0)),
  "EVENT_RETENTION_DAYS",
).pipe(Config.withDefault(30))

export const artifactsRetentionDays = Config.schema(
  Schema.Int.check(Schema.isGreaterThan(0)),
  "ARTIFACTS_RETENTION_DAYS",
).pipe(Config.withDefault(90))

export const ingestUrl = Config.String("INGEST_URL").pipe(
  Config.withDefault("http://localhost:4400"),
)

export const authTrustedOrigins = Config.String("AUTH_TRUSTED_ORIGINS").pipe(
  Config.withDefault(""),
  Config.map((origins) => origins.split(",").filter((origin) => origin !== "")),
)

type SocialProviderConfig = {
  readonly clientId: string
  readonly clientSecret: Redacted.Redacted
}

const socialProvider = (
  clientIdName: string,
  clientSecretName: string,
): Effect.Effect<Option.Option<SocialProviderConfig>, Config.ConfigError, FileSystem.FileSystem> =>
  Effect.all(
    {
      clientId: Config.String(clientIdName).pipe(Config.option),
      clientSecret: Effect.option(secret(clientSecretName)),
    },
    { concurrency: 1 },
  ).pipe(
    Effect.map(({ clientId, clientSecret }) =>
      Option.all([clientId, clientSecret]).pipe(
        Option.map(([id, value]) => ({ clientId: id, clientSecret: value })),
      ),
    ),
  )

export const authSocialProviders = Effect.all(
  {
    google: socialProvider("AUTH_GOOGLE_CLIENT_ID", "AUTH_GOOGLE_CLIENT_SECRET"),
    github: socialProvider("AUTH_GITHUB_CLIENT_ID", "AUTH_GITHUB_CLIENT_SECRET"),
  },
  { concurrency: 1 },
).pipe(
  Effect.map(({ google, github }) =>
    Object.assign(
      Option.isSome(google) ? { google: google.value } : {},
      Option.isSome(github) ? { github: github.value } : {},
    ),
  ),
)

export const logLevel = Config.LogLevel("LOG_LEVEL").pipe(Config.withDefault("Info"))

export const port = (name: string, fallback: number) =>
  Config.Port(name).pipe(Config.withDefault(fallback))
