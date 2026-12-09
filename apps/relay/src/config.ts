import { databaseUrl as databaseUrlSecret, logLevel, port } from "@watchpost/config"
import { ByteSize, Config, Effect } from "effect"

export const relayConfig = Effect.gen(function* () {
  const config = yield* Config.all({
    port: port("RELAY_PORT", 4400),
    maxBodyBytes: Config.ByteSize("MAX_BODY_BYTES").pipe(Config.withDefault(ByteSize.megabytes(1))),
    logLevel,
  })
  const databaseUrl = yield* databaseUrlSecret
  return { ...config, databaseUrl }
})
