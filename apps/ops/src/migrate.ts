import { NodeRuntime, NodeServices } from "@effect/platform-node"
import { migrate } from "@watchpost/postgres"
import { databaseUrl } from "@watchpost/runtime"
import { configProviderLayer } from "@watchpost/runtime/provider"
import { Console, Effect, Layer } from "effect"
import { Command, Flag } from "effect/cli"

const cliLayer = Layer.mergeAll(NodeServices.layer, configProviderLayer)

const command = Command.make(
  "migrate",
  {
    migrationsFolder: Flag.String("migrations-folder").pipe(Flag.withDefault("drizzle")),
  },
  Effect.fn("ops.migrate")(function* ({ migrationsFolder }) {
    const url = yield* databaseUrl.pipe(Effect.orDie)
    yield* migrate({ url, migrationsFolder })
    yield* Console.log(`迁移已完成 (${migrationsFolder})`)
  }),
)

NodeRuntime.runMain(command.pipe(Command.run({ version: "0.0.0" }), Effect.provide(cliLayer)))
