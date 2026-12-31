import { notificationQueueStats } from "@watchpost/alerts/db"
import { ingestQueueStats, type IngestQueueTopic } from "@watchpost/inbox/db"
import { monitorNotificationQueueStats } from "@watchpost/monitors/db"
import { Duration, Effect, Layer, Metric } from "effect"

import { periodicTask } from "./polling.ts"

const COLLECT_INTERVAL = Duration.seconds(15)
const INGEST_TOPICS = [
  "error",
  "transaction",
  "item",
] as const satisfies readonly IngestQueueTopic[]
const INGEST_STATES = ["pending", "processing", "failed"] as const
const DELIVERY_STATES = ["pending", "processing", "failed"] as const
const queueDepth = Metric.gauge("queue.depth", {
  description: "队列各状态任务数",
})

const recordQueueDepth = (
  queue: string,
  counts: readonly { readonly state: string; readonly count: number }[],
  states: readonly string[],
) =>
  Effect.forEach(
    states,
    (state) => {
      const count = counts.find((entry) => entry.state === state)?.count ?? 0
      return Metric.update(Metric.withAttributes(queueDepth, { queue, state }), count)
    },
    { concurrency: 1, discard: true },
  )

const collectQueueDepths = Effect.all(
  [
    ...INGEST_TOPICS.map((topic) =>
      ingestQueueStats(topic).pipe(
        Effect.flatMap((counts) => recordQueueDepth(`ingest.${topic}`, counts, INGEST_STATES)),
      ),
    ),
    notificationQueueStats().pipe(
      Effect.flatMap((counts) => recordQueueDepth("alert.notification", counts, DELIVERY_STATES)),
    ),
    monitorNotificationQueueStats().pipe(
      Effect.flatMap((counts) => recordQueueDepth("monitor.notification", counts, DELIVERY_STATES)),
    ),
  ],
  { concurrency: 5, discard: true },
)

export const queueDepthMetrics = Layer.effectDiscard(
  periodicTask(COLLECT_INTERVAL, "队列深度指标采集失败", collectQueueDepths),
)
