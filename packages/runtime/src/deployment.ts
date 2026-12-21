import { Config, Option, Schema } from "effect"

export const positiveInt = (name: string, fallback: number) =>
  Config.schema(Schema.Int.check(Schema.isGreaterThan(0)), name).pipe(Config.withDefault(fallback))

export const databaseUrl = Config.Redacted("DATABASE_URL")
export const authSecret = Config.Redacted("AUTH_SECRET")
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
  Config.map((origins) =>
    origins
      .split(",")
      .map((origin) => origin.trim())
      .filter((origin) => origin !== ""),
  ),
)

const socialProvider = (clientIdName: string, clientSecretName: string) =>
  Config.all({
    clientId: Config.option(Config.String(clientIdName)),
    clientSecret: Config.option(Config.Redacted(clientSecretName)),
  }).pipe(
    Config.map(({ clientId, clientSecret }) =>
      Option.all([clientId, clientSecret]).pipe(
        Option.map(([id, value]) => ({ clientId: id, clientSecret: value })),
      ),
    ),
  )

export const authSocialProviders = Config.all({
  google: socialProvider("AUTH_GOOGLE_CLIENT_ID", "AUTH_GOOGLE_CLIENT_SECRET"),
  github: socialProvider("AUTH_GITHUB_CLIENT_ID", "AUTH_GITHUB_CLIENT_SECRET"),
}).pipe(
  Config.map(({ google, github }) => ({
    ...(Option.isSome(google) ? { google: google.value } : {}),
    ...(Option.isSome(github) ? { github: github.value } : {}),
  })),
)

export type LogFormat = "pretty" | "json"

export const logLevel = Config.LogLevel("LOG_LEVEL").pipe(Config.withDefault("Info"))
export const logFormat = Config.Literals(["pretty", "json"], "LOG_FORMAT").pipe(
  Config.withDefault<LogFormat>("pretty"),
)
export const dbMaxConnections = (fallback: number) => positiveInt("DB_MAX_CONNECTIONS", fallback)
export const port = (name: string, fallback: number) =>
  Config.Port(name).pipe(Config.withDefault(fallback))
