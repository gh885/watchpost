import {
  ACTION_CONSUMER_VALUES,
  ActionPositionSchema,
  RecordedActionSchema,
} from "@watchpost/issues"
import { ActionLog } from "@watchpost/issues/db"
import { Database } from "@watchpost/postgres"
import { Effect, Option, Schema } from "effect"
import { Command, Flag } from "effect/cli"

import { dryRunFlag, positiveIntSchema, printJson, validationCheck, yesFlag } from "../cli.ts"

const consumer = Flag.Literals("consumer", ACTION_CONSUMER_VALUES).pipe(Flag.withDefault("worker"))

const printDump = printJson(
  Schema.Struct({
    actions: Schema.Array(RecordedActionSchema),
    lastPosition: Schema.OptionFromNullOr(ActionPositionSchema),
  }),
)
const printResetPreview = printJson(
  Schema.Struct({
    consumer: Schema.String,
    dryRun: Schema.Boolean,
    cursor: Schema.OptionFromNullOr(ActionPositionSchema),
  }),
)
const printReset = printJson(
  Schema.Struct({
    consumer: Schema.String,
    cleared: Schema.Boolean,
  }),
)

const dumpConfig = {
  consumer,
  limit: Flag.Int("limit").pipe(Flag.withSchema(positiveIntSchema), Flag.withDefault(100)),
}
const resetConfig = { consumer, dryRun: dryRunFlag, yes: yesFlag }

const dumpActions = Effect.fn("ops.dumpActions")(function* (
  input: Command.Command.Config.Infer<typeof dumpConfig>,
) {
  const log = yield* ActionLog
  const cursor = yield* log.cursor(input.consumer)
  const database = yield* Database
  const actions = yield* database.transaction(log.read({ cursor, limit: input.limit }))
  yield* printDump({
    actions,
    lastPosition: Option.fromUndefinedOr(actions.at(-1)?.position),
  })
})

const resetActions = Effect.fn("ops.resetActions")(function* (
  input: Pick<Command.Command.Config.Infer<typeof resetConfig>, "consumer" | "dryRun">,
) {
  const log = yield* ActionLog
  if (input.dryRun) {
    const cursor = yield* log.cursor(input.consumer)
    yield* printResetPreview({ consumer: input.consumer, dryRun: true, cursor })
    return
  }
  const database = yield* Database
  const cleared = yield* database.transaction(log.reset(input.consumer))
  yield* printReset({ consumer: input.consumer, cleared })
})

const dump = Command.make("dump", dumpConfig, (input) => dumpActions(input)).pipe(
  Command.withDescription("读取 action log"),
)

const reset = Command.make("reset", resetConfig, (input) => resetActions(input)).pipe(
  validationCheck((input) =>
    input.dryRun || input.yes ? undefined : "重置游标需要 --yes（可先用 --dry-run 查看当前游标）",
  ),
  Command.withDescription("将 action log 消费者游标复位到起点"),
)

export const actionLogCommand = Command.make("action-log").pipe(
  Command.withDescription("查看与重置 action log 游标"),
  Command.withSubcommands([dump, reset]),
)
