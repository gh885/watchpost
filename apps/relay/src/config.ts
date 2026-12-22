import { databaseUrl, dbMaxConnections, logFormat, logLevel, port } from "@watchpost/runtime"
import { ByteSize, Config } from "effect"

export const relayConfig = Config.all({
  port: port("RELAY_PORT", 4400),
  maxBodyBytes: Config.ByteSize("MAX_BODY_BYTES").pipe(Config.withDefault(ByteSize.mebibytes(10))),
  logLevel,
  logFormat,
  dbMaxConnections: dbMaxConnections(10),
  databaseUrl,
})
