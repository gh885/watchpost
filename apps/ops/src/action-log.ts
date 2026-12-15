import { NodeRuntime, NodeServices } from "@effect/platform-node"
import { databaseUrl } from "@watchpost/config"
import { RecordedActionSchema } from "@watchpost/issues"
import { actionLogLayer as actions } from "@watchpost/issues/db"
import { ActionLog } from "@watchpost/issues/service"
import { live as postgres } from "@watchpost/postgres"
import { ConfigProvider, Console, Effect, Layer, Schema } from "effect"
import { Command, Flag } from "effect/cli"

const connection = Layer.unwrap(Effect.map(databaseUrl, (url) => postgres({ url }))).pipe(
  Layer.orDie,
)

const consumerName = Flag.String("consumer").pipe(Flag.withDefault("worker"))

const dump = Command.make(
  "dump",
  {
    limit: Flag.Int("limit").pipe(Flag.withDefault(100)),
    consumer: consumerName,
  },
  Effect.fn("ops.dumpActions")(function* ({ limit, consumer }) {
    const log = yield* ActionLog
    const cursor = yield* log.cursor(consumer).pipe(Effect.orDie)
    const recorded = yield* log.read({ cursor, limit }).pipe(Effect.orDie)
    yield* Effect.forEach(
      recorded,
      (entry) =>
        Effect.flatMap(
          Schema.encodeEffect(Schema.fromJsonString(RecordedActionSchema))(entry),
          (line) => Console.log(line),
        ),
      { discard: true, concurrency: 1 },
    )
    const last = recorded.at(-1)
    yield* Console.log(last === undefined ? "没有可读取的活动" : `最后位置 ${last.position.id}`)
    return yield* Effect.void
  }),
)

const reset = Command.make(
  "reset",
  { consumer: consumerName },
  Effect.fn("ops.resetActions")(function* ({ consumer }) {
    const log = yield* ActionLog
    yield* log.advance(consumer, { occurredAt: 0, id: 0 }).pipe(Effect.orDie)
    yield* Console.log(`已把 ${consumer} 的游标复位到起点`)
    return yield* Effect.void
  }),
)

const program = Command.make("action-log").pipe(Command.withSubcommands([dump, reset]))

const runtimeLayers = Layer.mergeAll(
  NodeServices.layer,
  ConfigProvider.layer(ConfigProvider.fromEnv()),
  connection.pipe(Layer.provide(NodeServices.layer)),
  actions,
)

NodeRuntime.runMain(program.pipe(Command.run({ version: "0.0.0" }), Effect.provide(runtimeLayers)))
