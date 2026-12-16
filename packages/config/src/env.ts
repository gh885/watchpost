import { Config, Effect, Option, Schema } from "effect"

import { secret } from "./secret.ts"

const positiveInt = (name: string, fallback: number) =>
  Config.schema(Schema.Int.check(Schema.isGreaterThan(0)), name).pipe(Config.withDefault(fallback))

export const databaseUrl = secret("DATABASE_URL")
export const authSecret = secret("AUTH_SECRET")
export const authBaseUrl = Config.String("AUTH_BASE_URL").pipe(
  Config.withDefault("http://localhost:4401"),
)
export const authConsoleUrl = Config.String("AUTH_CONSOLE_URL").pipe(
  Config.withDefault("http://localhost:4600"),
)
export const eventRetentionDays = positiveInt("EVENT_RETENTION_DAYS", 30)
export const artifactsRetentionDays = positiveInt("ARTIFACTS_RETENTION_DAYS", 90)
export const ingestUrl = Config.String("INGEST_URL").pipe(
  Config.withDefault("http://localhost:4400"),
)
export const authTrustedOrigins = Config.String("AUTH_TRUSTED_ORIGINS").pipe(
  Config.withDefault(""),
  Config.map((origins) => origins.split(",").filter((origin) => origin !== "")),
)

const socialProvider = (clientIdName: string, clientSecretName: string) =>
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
