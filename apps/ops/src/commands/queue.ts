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
import { Console, Effect, Option, Schema } from "effect"
import { Command, Flag } from "effect/cli"

import { logJson, runCli } from "../cli.ts"

const QUEUE_NAMES = ["ingest-error", "ingest-transaction", "ingest-item", "notification"] as const
type QueueName = (typeof QUEUE_NAMES)[number]

const ingestTopicOf = (queue: Exclude<QueueName, "notification">): IngestQueueTopic => {
  if (queue === "ingest-transaction") return "transaction"
  if (queue === "ingest-item") return "item"
  return "error"
}

const uuidSchema = Schema.String.check(Schema.isUUID())
const positiveInt = Schema.Int.check(Schema.isGreaterThan(0))

const StateCountSchema = Schema.Struct({ state: Schema.String, count: Schema.Int })
const printStatus = logJson(
  Schema.Struct({
    ingestError: Schema.Array(StateCountSchema),
    ingestTransaction: Schema.Array(StateCountSchema),
    ingestItem: Schema.Array(StateCountSchema),
    notification: Schema.Array(StateCountSchema),
  }),
)
const printFailedIngest = logJson(
  Schema.Struct({
    id: Schema.String,
    projectId: Schema.String,
    key: Schema.String,
    attempts: Schema.Int,
    lastError: Schema.NullOr(Schema.String),
    availableAt: Schema.Finite,
  }),
)
const printFailedNotification = logJson(
  Schema.Struct({
    id: Schema.String,
    ruleId: Schema.String,
    hitId: Schema.String,
    attempts: Schema.Int,
    lastError: Schema.NullOr(Schema.String),
    availableAt: Schema.Finite,
  }),
)
const printReplay = logJson(Schema.Struct({ queue: Schema.String, replayed: Schema.Int }))

const status = Command.make(
  "status",
  {},
  Effect.fn("ops.queueStatus")(function* () {
    const ingestError = yield* ingestQueueStats("error").pipe(Effect.orDie)
    const ingestTransaction = yield* ingestQueueStats("transaction").pipe(Effect.orDie)
    const ingestItem = yield* ingestQueueStats("item").pipe(Effect.orDie)
    const notification = yield* notificationQueueStats().pipe(Effect.orDie)
    yield* printStatus({ ingestError, ingestTransaction, ingestItem, notification })
  }),
)

const failed = Command.make(
  "failed",
  {
    queue: Flag.Literals("queue", QUEUE_NAMES),
    limit: Flag.Int("limit").pipe(Flag.withSchema(positiveInt), Flag.withDefault(50)),
  },
  Effect.fn("ops.queueFailed")(function* ({ queue, limit }) {
    if (queue !== "notification") {
      const rows = yield* listFailedIngest(ingestTopicOf(queue), limit).pipe(Effect.orDie)
      yield* Effect.forEach(rows, printFailedIngest, { discard: true, concurrency: 1 })
      yield* Console.log(`${rows.length} 条失败的 ${queue} 任务`)
      return
    }
    const rows = yield* listFailedNotifications(limit).pipe(Effect.orDie)
    yield* Effect.forEach(rows, printFailedNotification, { discard: true, concurrency: 1 })
    yield* Console.log(`${rows.length} 条失败的通知任务`)
  }),
)

const replay = Command.make(
  "replay",
  {
    queue: Flag.Literals("queue", QUEUE_NAMES),
    id: Flag.String("id").pipe(Flag.withSchema(uuidSchema), Flag.optional),
    all: Flag.Boolean("all"),
  },
  Effect.fn("ops.queueReplay")(function* ({ queue, id, all }) {
    if (Option.isNone(id) && !all) {
      return yield* Effect.die("必须指定 --id <uuid> 或 --all")
    }
    if (Option.isSome(id) && all) {
      return yield* Effect.die("不能同时指定 --id 与 --all")
    }
    const replayed =
      queue !== "notification"
        ? yield* replayFailedIngest(ingestTopicOf(queue), id).pipe(Effect.orDie)
        : yield* replayFailedNotifications(id).pipe(Effect.orDie)
    return yield* printReplay({ queue, replayed })
  }),
)

runCli(Command.make("queue").pipe(Command.withSubcommands([status, failed, replay])))
