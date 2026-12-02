import { Config } from "effect";

export const apiConfig = Config.all({
  port: Config.Port("PORT").pipe(Config.withDefault(4401)),
  databaseUrl: Config.Redacted("DATABASE_URL"),
  logLevel: Config.LogLevel("LOG_LEVEL").pipe(Config.withDefault("Info")),
});
