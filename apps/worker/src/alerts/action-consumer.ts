import { Effect, Metric } from "effect"

import { actionLogConsumer } from "../queue/polling.ts"

const consumed = Metric.frequency("action_log.consumed")

export const actionConsumer = (options: { readonly pollMilliseconds: number }) =>
  actionLogConsumer({
    consumerName: "worker",
    span: "action.drain",
    errorMessage: "活动流消费失败",
    doneMessage: "活动流已消费",
    pollMilliseconds: options.pollMilliseconds,
    process: (entries) =>
      Effect.forEach(entries, (entry) => Effect.logDebug("活动流", entry), {
        discard: true,
        concurrency: 1,
      }),
    afterAdvance: (entries) =>
      Effect.forEach(entries, (entry) => Metric.update(consumed, entry.action.type), {
        discard: true,
        concurrency: 1,
      }),
  })
