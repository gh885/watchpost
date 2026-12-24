import { AttachmentStore, UserFeedbackStore } from "@watchpost/eventstore/service"
import { CorruptError } from "@watchpost/failure"
import type { DataCategory, IngestItemPayload } from "@watchpost/inbox"
import {
  IngestItemQueue,
  OutcomeStore,
  singleOutcome,
  type ItemDelivery,
  type OutcomeRecord,
} from "@watchpost/inbox/service"
import { CronMonitorStore } from "@watchpost/monitors/service"
import { Database } from "@watchpost/postgres"
import { nowEpochSeconds } from "@watchpost/runtime/runtime"
import { Data, Effect, Layer, Option } from "effect"

import { queueConsumer } from "../polling.ts"
import { runWithLeaseTimeout } from "./failure.ts"

class ItemLeaseLost extends Data.TaggedError("ItemLeaseLost") {}

type ItemProcessResult =
  | { readonly kind: "lease_lost" }
  | {
      readonly kind: "attachment" | "feedback" | "check_in"
      readonly outcome: Option.Option<OutcomeRecord>
    }

type ItemStores = {
  readonly attachments: AttachmentStore["Service"]
  readonly feedbackStore: UserFeedbackStore["Service"]
  readonly cronMonitors: CronMonitorStore["Service"]
}

const categoryOfItem = (payload: IngestItemPayload): DataCategory => {
  if (payload.kind === "attachment") return "attachment"
  if (payload.kind === "feedback") return "feedback"
  return "monitor"
}

const eventIdOfItem = (payload: IngestItemPayload): Option.Option<string> =>
  payload.kind === "check_in" ? payload.checkInId : Option.some(payload.eventId)

const saveItemInTx = Effect.fnUntraced(function* (stores: ItemStores, delivery: ItemDelivery) {
  const { payload } = delivery
  if (payload.kind === "attachment") {
    if (Option.isNone(delivery.blob)) {
      return yield* new CorruptError({ reason: "附件载荷缺少二进制内容" })
    }
    yield* stores.attachments.save({
      projectId: payload.projectId,
      eventId: payload.eventId,
      issueId: Option.none(),
      name: payload.filename,
      type: payload.attachmentType,
      contentType: payload.contentType,
      data: delivery.blob.value,
      receivedAt: payload.receivedAt,
    })
    return Option.none<OutcomeRecord>()
  }
  if (payload.kind === "feedback") {
    const result = yield* stores.feedbackStore.save({
      projectId: payload.projectId,
      eventId: payload.eventId,
      associatedEventId: payload.associatedEventId,
      source: payload.source,
      name: payload.name,
      email: payload.email,
      message: payload.message,
      url: payload.url,
      environment: payload.environment,
      release: payload.release,
      timestamp: payload.timestamp,
      receivedAt: payload.receivedAt,
    })
    if (result.kind === "created" || result.kind === "updated") {
      return Option.some(
        singleOutcome({
          eventId: Option.some(payload.eventId),
          category: "feedback",
          outcome: "accepted",
          reason: Option.none(),
        }),
      )
    }
    if (result.kind === "conflict") {
      return Option.some(
        singleOutcome({
          eventId: Option.some(payload.eventId),
          category: "feedback",
          outcome: "invalid",
          reason: Option.some("duplicate_report"),
        }),
      )
    }
    return Option.none<OutcomeRecord>()
  }
  const result = yield* stores.cronMonitors.recordCheckIn({
    projectId: payload.projectId,
    monitorSlug: payload.monitorSlug,
    checkInId: payload.checkInId,
    useLatest: payload.useLatest,
    status: payload.status,
    environment: payload.environment,
    durationMs: payload.durationMs,
    release: payload.release,
    traceId: payload.traceId,
    monitorConfig: payload.monitorConfig,
    receivedAt: payload.receivedAt,
  })
  return Option.some(
    result.outcome === "accepted"
      ? singleOutcome({
          eventId: Option.some(result.checkIn.guid),
          category: "monitor",
          outcome: "accepted",
          reason: Option.none(),
        })
      : singleOutcome({
          eventId: payload.checkInId,
          category: "monitor",
          outcome: "filtered",
          reason: Option.some(result.reason),
        }),
  )
})

export type ItemConsumerOptions = {
  readonly concurrency: number
  readonly leaseSeconds: number
  readonly maxAttempts: number
  readonly pollMilliseconds: number
  readonly retryBackoffCapSeconds: number
}

export const itemConsumer = (options: ItemConsumerOptions) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const queue = yield* IngestItemQueue
      const recorded = yield* OutcomeStore
      const stores: ItemStores = {
        attachments: yield* AttachmentStore,
        feedbackStore: yield* UserFeedbackStore,
        cronMonitors: yield* CronMonitorStore,
      }
      const database = yield* Database

      const recordFailure = Effect.fnUntraced(function* (delivery: ItemDelivery, code: string) {
        const receivedAt = yield* nowEpochSeconds
        yield* recorded
          .record(delivery.payload.projectId, receivedAt, [
            singleOutcome({
              eventId: eventIdOfItem(delivery.payload),
              category: categoryOfItem(delivery.payload),
              outcome: "invalid",
              reason: Option.some(code),
            }),
          ])
          .pipe(Effect.ignore)
      })

      const execute = Effect.fn("ingest.item.process")(function* (delivery: ItemDelivery) {
        return yield* runWithLeaseTimeout(
          database
            .transaction(
              Effect.gen(function* () {
                const outcome = yield* saveItemInTx(stores, delivery)
                const completed = yield* queue.complete(delivery)
                if (!completed) return yield* new ItemLeaseLost()
                return { kind: delivery.payload.kind, outcome } satisfies ItemProcessResult
              }),
            )
            .pipe(
              Effect.catchTag("ItemLeaseLost", () =>
                Effect.succeed<ItemProcessResult>({ kind: "lease_lost" }),
              ),
            ),
          {
            leaseSeconds: options.leaseSeconds,
            timeoutReason: "入站项处理超时",
            errorMessage: "入站项处理失败",
            logContext: {
              itemType: delivery.payload.kind,
              deliveryId: delivery.id,
              attempts: delivery.attempts,
            },
          },
        )
      })

      yield* queueConsumer({
        span: "ingest.item.consume",
        metric: "ingest.item.processing.outcomes",
        errorMessage: "入站项消费循环失败",
        exhaustedMessage: "入站项重试耗尽",
        deliveryLogKey: "deliveryId",
        pollMilliseconds: options.pollMilliseconds,
        maxAttempts: options.maxAttempts,
        backoffCapSeconds: options.retryBackoffCapSeconds,
        concurrency: options.concurrency,
        claim: (limit) => queue.claim(options.leaseSeconds, limit),
        execute,
        exhaust: queue.exhaust,
        complete: (_, value) => Effect.succeed(value.kind !== "lease_lost"),
        fail: (delivery, failure, retryAfter) => queue.fail(delivery, { failure, retryAfter }),
        completedMetric: (value) => value.kind,
        onCompleted: (delivery, value) =>
          Effect.gen(function* () {
            if (value.kind !== "lease_lost" && Option.isSome(value.outcome)) {
              yield* recorded
                .record(delivery.payload.projectId, delivery.payload.receivedAt, [
                  value.outcome.value,
                ])
                .pipe(Effect.ignore)
            }
            yield* Effect.logDebug("入站项处理完成", {
              deliveryId: delivery.id,
              kind: value.kind,
            })
          }),
        onExhausted: (delivery) => recordFailure(delivery, "attempts_exhausted"),
        onFailed: (delivery, failure) => recordFailure(delivery, failure.code),
      })
    }),
  )
