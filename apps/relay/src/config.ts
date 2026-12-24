import { databaseUrl, dbMaxConnections, logFormat, logLevel, port } from "@watchpost/runtime"
import { ByteSize, Config } from "effect"

export const relayConfig = Config.all({
  port: port("RELAY_PORT", 4400),
  maxBodyBytes: Config.ByteSize("MAX_BODY_BYTES").pipe(Config.withDefault(ByteSize.mebibytes(10))),
  outcomeFlushMilliseconds: Config.Int("RELAY_OUTCOME_FLUSH_MILLISECONDS").pipe(
    Config.withDefault(1000),
  ),
  authCacheTtlSeconds: Config.Int("RELAY_AUTH_CACHE_TTL_SECONDS").pipe(Config.withDefault(5)),
  logLevel,
  logFormat,
  dbMaxConnections: dbMaxConnections(10),
  databaseUrl,
})
