import {
  listFailedNotifications,
  notificationQueueStats,
  replayFailedNotifications,
} from "@watchpost/alerts/db"
import {
  ingestQueueStats,
  listFailedIngest,
  replayFailedIngest,
  type IngestQueueTopic,
} from "@watchpost/inbox/db"
import { Effect, Option, Schema } from "effect"
import { CliError, Command, Flag } from "effect/cli"

import {
  dryRunFlag,
  positiveIntSchema,
  printJson,
  uuidSchema,
  withCliError,
  yesFlag,
} from "../cli.ts"

const QUEUE_NAMES = ["ingest-error", "ingest-transaction", "ingest-item", "notification"] as const
type QueueName = (typeof QUEUE_NAMES)[number]

const ingestTopicOf = (queue: Exclude<QueueName, "notification">): IngestQueueTopic => {
  if (queue === "ingest-transaction") return "transaction"
  if (queue === "ingest-item") return "item"
  return "error"
}

const StateCountSchema = Schema.Struct({ state: Schema.String, count: Schema.Int })
const printStatus = printJson(
  Schema.Struct({
    ingestError: Schema.Array(StateCountSchema),
    ingestTransaction: Schema.Array(StateCountSchema),
    ingestItem: Schema.Array(StateCountSchema),
    notification: Schema.Array(StateCountSchema),
  }),
)
const FailedIngestSchema = Schema.Struct({
  id: Schema.String,
  projectId: Schema.String,
  key: Schema.String,
  attempts: Schema.Int,
  lastError: Schema.NullOr(Schema.String),
  availableAt: Schema.Finite,
})
const FailedNotificationSchema = Schema.Struct({
  id: Schema.String,
  ruleId: Schema.String,
  hitId: Schema.String,
  attempts: Schema.Int,
  lastError: Schema.NullOr(Schema.String),
  availableAt: Schema.Finite,
})
const printFailedIngest = printJson(
  Schema.Struct({ queue: Schema.String, items: Schema.Array(FailedIngestSchema) }),
)
const printFailedNotification = printJson(
  Schema.Struct({ queue: Schema.String, items: Schema.Array(FailedNotificationSchema) }),
)
const printReplay = printJson(Schema.Struct({ queue: Schema.String, replayed: Schema.Int }))
const printReplayPreview = printJson(
  Schema.Struct({ queue: Schema.String, dryRun: Schema.Boolean, failed: Schema.Int }),
)

const status = Command.make("status", {}, () =>
  withCliError(
    Effect.gen(function* () {
      const [ingestError, ingestTransaction, ingestItem, notification] = yield* Effect.all(
        [
          ingestQueueStats("error"),
          ingestQueueStats("transaction"),
          ingestQueueStats("item"),
          notificationQueueStats(),
        ],
        { concurrency: 4 },
      )
      yield* printStatus({ ingestError, ingestTransaction, ingestItem, notification })
    }).pipe(Effect.withSpan("ops.queueStatus")),
  ),
).pipe(Command.withDescription("查看各队列状态计数"))

const failed = Command.make(
  "failed",
  {
    queue: Flag.Literals("queue", QUEUE_NAMES),
    limit: Flag.Int("limit").pipe(Flag.withSchema(positiveIntSchema), Flag.withDefault(50)),
  },
  (input) =>
    withCliError(
      Effect.gen(function* () {
        if (input.queue === "notification") {
          const items = yield* listFailedNotifications(input.limit)
          yield* printFailedNotification({ queue: input.queue, items })
          return
        }
        const items = yield* listFailedIngest(ingestTopicOf(input.queue), input.limit)
        yield* printFailedIngest({ queue: input.queue, items })
      }).pipe(Effect.withSpan("ops.queueFailed")),
    ),
).pipe(Command.withDescription("列出失败任务"))

type ReplayFlags = {
  readonly id: Option.Option<string>
  readonly all: boolean
  readonly dryRun: boolean
  readonly yes: boolean
}

const replayError = (input: ReplayFlags): string | undefined => {
  if (Option.isNone(input.id) && !input.all) return "必须指定 --id <uuid> 或 --all"
  if (Option.isSome(input.id) && input.all) return "不能同时指定 --id 与 --all"
  if (input.dryRun && !input.all) return "--dry-run 仅支持与 --all 一起使用"
  if (input.all && !input.dryRun && !input.yes) {
    return "重放全部失败任务需要 --yes（可先用 --dry-run 预览数量）"
  }
  return undefined
}

const replay = Command.make(
  "replay",
  {
    queue: Flag.Literals("queue", QUEUE_NAMES),
    id: Flag.String("id").pipe(Flag.withSchema(uuidSchema), Flag.optional),
    all: Flag.Boolean("all").pipe(Flag.withDefault(false)),
    dryRun: dryRunFlag,
    yes: yesFlag,
  },
  (input) =>
    withCliError(
      Effect.gen(function* () {
        if (input.dryRun) {
          const counts =
            input.queue === "notification"
              ? yield* notificationQueueStats()
              : yield* ingestQueueStats(ingestTopicOf(input.queue))
          const failedCount = counts.find((entry) => entry.state === "failed")?.count ?? 0
          yield* printReplayPreview({ queue: input.queue, dryRun: true, failed: failedCount })
          return
        }
        const replayed =
          input.queue === "notification"
            ? yield* replayFailedNotifications(input.id)
            : yield* replayFailedIngest(ingestTopicOf(input.queue), input.id)
        yield* printReplay({ queue: input.queue, replayed })
      }).pipe(Effect.withSpan("ops.queueReplay")),
    ),
).pipe(
  Command.validate((input) => {
    const message = replayError(input)
    return message === undefined
      ? Effect.void
      : Effect.fail(new CliError.ValidationError({ message }))
  }),
  Command.withDescription("重放失败任务"),
)

export const queueCommand = Command.make("queue").pipe(
  Command.withDescription("查看与重放失败队列"),
  Command.withSubcommands([status, failed, replay]),
)
