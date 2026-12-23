import { RecordedActionSchema } from "@watchpost/issues"
import { actionLogLayer } from "@watchpost/issues/db"
import { ActionLog } from "@watchpost/issues/service"
import { Console, Effect } from "effect"
import { Command, Flag } from "effect/cli"

import { logJson, runCli } from "../cli.ts"

const consumer = Flag.String("consumer").pipe(Flag.withDefault("worker"))
const printAction = logJson(RecordedActionSchema)

const dump = Command.make(
  "dump",
  { limit: Flag.Int("limit").pipe(Flag.withDefault(100)), consumer },
  Effect.fn("ops.dumpActions")(function* ({ limit, consumer: name }) {
    const log = yield* ActionLog
    const cursor = yield* log.cursor(name).pipe(Effect.orDie)
    const recorded = yield* log.read({ cursor, limit }).pipe(Effect.orDie)
    yield* Effect.forEach(recorded, printAction, { discard: true, concurrency: 1 })
    const last = recorded.at(-1)
    yield* Console.log(last === undefined ? "没有可读取的活动" : `最后位置 ${last.position.id}`)
  }),
)

const reset = Command.make(
  "reset",
  { consumer },
  Effect.fn("ops.resetActions")(function* ({ consumer: name }) {
    const log = yield* ActionLog
    yield* log.advance(name, { occurredAt: 0, id: 0 }).pipe(Effect.orDie)
    yield* Console.log(`已把 ${name} 的游标复位到起点`)
  }),
)

runCli(Command.make("action-log").pipe(Command.withSubcommands([dump, reset])), actionLogLayer)
