import { PAGE_LIMIT_MAX } from "@watchpost/api"
import { databaseUrl as databaseUrlSecret, logLevel, port } from "@watchpost/config"
import { Config, Effect, Schema } from "effect"

export const apiConfig = Effect.gen(function* () {
  const config = yield* Config.all({
    port: port(4401),
    pageSize: Config.schema(
      Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: PAGE_LIMIT_MAX })),
      "PAGE_SIZE",
    ).pipe(Config.withDefault(50)),
    logLevel,
  })
  const databaseUrl = yield* databaseUrlSecret
  return { ...config, databaseUrl }
})
