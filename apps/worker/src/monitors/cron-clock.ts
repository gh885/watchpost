import { CronMonitorStore } from "@watchpost/monitors/db"
import { nowEpochSeconds } from "@watchpost/runtime/runtime"
import { Duration, Effect, Layer } from "effect"

import { periodicTask } from "../queue/polling.ts"

const CRON_SWEEP_INTERVAL = Duration.seconds(30)
const CRON_SWEEP_BATCH_LIMIT = 500

const sweepCronClock = Effect.fn("crons.clockSweep")(function* () {
  const store = yield* CronMonitorStore
  const now = yield* nowEpochSeconds
  const missed = yield* store.sweepMissed(now, CRON_SWEEP_BATCH_LIMIT)
  const timedOut = yield* store.sweepTimeouts(now, CRON_SWEEP_BATCH_LIMIT)
  if (missed > 0 || timedOut > 0) {
    yield* Effect.logInfo("Cron 时钟扫描完成", { missed, timedOut })
  }
  return { missed, timedOut }
})

export const cronClockSweep = Layer.effectDiscard(
  periodicTask(CRON_SWEEP_INTERVAL, "Cron 漏签与超时扫描失败", sweepCronClock()),
)
