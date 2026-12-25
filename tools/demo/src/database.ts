import { live as postgres } from "@watchpost/postgres"
import { Effect, Exit, Layer, Redacted, Schema } from "effect"

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"])

export const demoPostgresLayer = (url: Redacted.Redacted) =>
  Layer.unwrap(
    Effect.gen(function* () {
      const exit = Schema.decodeExit(Schema.URLFromString)(Redacted.value(url))
      if (Exit.isFailure(exit)) return yield* Effect.die(new Error("DATABASE_URL 格式无效"))
      const { hostname, pathname } = exit.value
      if (!LOCAL_HOSTS.has(hostname) && !pathname.toLowerCase().includes("demo")) {
        return yield* Effect.die(new Error("演示种子仅允许本地数据库或库名包含 demo 的数据库"))
      }
      return postgres({ url })
    }),
  )
