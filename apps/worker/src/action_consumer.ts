import { ActionLog } from "@watchpost/issues/service"
import { Cause, Duration, Effect, Layer, Metric, Schedule } from "effect"

const CONSUMER_NAME = "worker"

const BATCH_SIZE = 100

export const actionConsumer = (options: { readonly pollMilliseconds: number }) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const log = yield* ActionLog
      const consumed = Metric.frequency("action_log.consumed")

      const drain = Effect.fn("action.drain")(function* () {
        const cursor = yield* log.cursor(CONSUMER_NAME)
        const actions = yield* log.read({ cursor, limit: BATCH_SIZE })
        const last = actions.at(-1)
        if (last === undefined) {
          yield* Effect.sleep(Duration.millis(options.pollMilliseconds))
          return
        }
        yield* Effect.forEach(actions, (entry) => Effect.logDebug("活动流", entry), {
          discard: true,
          concurrency: 1,
        })
        yield* log.advance(CONSUMER_NAME, last.position)
        yield* Effect.forEach(actions, (entry) => Metric.update(consumed, entry.action.type), {
          discard: true,
          concurrency: 1,
        })
        yield* Effect.logDebug("活动流已消费", { count: actions.length, position: last.position })
      })

      yield* drain().pipe(
        Effect.catchCauseIf(
          (cause) => !Cause.hasInterrupts(cause),
          (cause) =>
            Effect.logError("活动流消费失败", cause).pipe(Effect.andThen(Effect.sleep("1 second"))),
        ),
        Effect.repeat(Schedule.forever),
      )
    }),
  )
