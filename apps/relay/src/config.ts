import { databaseUrl, logLevel, port } from "@watchpost/runtime"
import { ByteSize, Config } from "effect"

export const relayConfig = Config.all({
  port: port("RELAY_PORT", 4400),
  maxBodyBytes: Config.ByteSize("MAX_BODY_BYTES").pipe(Config.withDefault(ByteSize.megabytes(1))),
  logLevel,
  databaseUrl,
})
