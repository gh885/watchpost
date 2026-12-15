import { assert, describe, it } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"
import { initialTransition, transition } from "xstate"

import { deliveryLifecycleMachine, runDeliveryLifecycle } from "../src/delivery_lifecycle.ts"

const positiveInt = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 20 }))
const capSeconds = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 3600 }))

describe("投递生命周期状态机不变量", () => {
  it.prop(
    "attempts 超过 maxAttempts 时不进入 executing，直接结算 exhaust 或 leaseLost",
    {
      maxAttempts: positiveInt,
      overflow: positiveInt,
      backoffCapSeconds: capSeconds,
      settled: Schema.Boolean,
    },
    ({ maxAttempts, overflow, backoffCapSeconds, settled }) => {
      const [initial] = initialTransition(deliveryLifecycleMachine, {
        attempts: maxAttempts + overflow,
        maxAttempts,
        backoffCapSeconds,
      })
      assert.strictEqual(initial.value, "settlingExhausted")
      const [done] = transition(deliveryLifecycleMachine, initial, {
        type: settled ? "SETTLED" : "LEASE_LOST",
      })
      assert.strictEqual(done.value, settled ? "exhausted" : "leaseLost")
      assert.strictEqual(done.status, "done")
    },
  )

  it.prop(
    "预算内执行失败时，仅可重试且 attempts < maxAttempts 才退避重试，且退避不超过上限",
    {
      attempts: positiveInt,
      extraBudget: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 10 })),
      backoffCapSeconds: capSeconds,
      retryable: Schema.Boolean,
      settled: Schema.Boolean,
    },
    ({ attempts, extraBudget, backoffCapSeconds, retryable, settled }) => {
      const maxAttempts = attempts + extraBudget
      const [initial] = initialTransition(deliveryLifecycleMachine, {
        attempts,
        maxAttempts,
        backoffCapSeconds,
      })
      assert.strictEqual(initial.value, "executing")

      const [settling] = transition(deliveryLifecycleMachine, initial, {
        type: "FAILED",
        retryable,
      })
      const expectRetry = retryable && attempts < maxAttempts
      if (expectRetry) {
        assert.strictEqual(settling.value, "settlingRetry")
        assert.isTrue(Option.isSome(settling.context.retryAfterSeconds))
        if (Option.isSome(settling.context.retryAfterSeconds)) {
          assert.strictEqual(
            settling.context.retryAfterSeconds.value,
            Math.min(backoffCapSeconds, 2 ** attempts),
          )
          assert.isAtMost(settling.context.retryAfterSeconds.value, backoffCapSeconds)
        }
      } else {
        assert.strictEqual(settling.value, "settlingFailed")
        assert.isTrue(Option.isNone(settling.context.retryAfterSeconds))
      }

      const [done] = transition(deliveryLifecycleMachine, settling, {
        type: settled ? "SETTLED" : "LEASE_LOST",
      })
      assert.strictEqual(done.value, settled ? (expectRetry ? "retried" : "failed") : "leaseLost")
      assert.strictEqual(done.status, "done")
    },
  )

  it.effect("runDeliveryLifecycle 在超预算时不执行业务回调，直接调用 exhaust", () =>
    Effect.gen(function* () {
      let executed = 0
      let exhausted = 0
      const outcome = yield* runDeliveryLifecycle({
        policy: { attempts: 4, maxAttempts: 3, backoffCapSeconds: 60 },
        execute: Effect.sync(() => {
          executed += 1
          return { kind: "succeeded" as const, value: "ok" }
        }),
        exhaust: Effect.sync(() => {
          exhausted += 1
          return true
        }),
        complete: () => Effect.succeed(true),
        fail: () => Effect.succeed(true),
      })
      assert.deepStrictEqual(outcome, { kind: "exhausted" })
      assert.strictEqual(executed, 0)
      assert.strictEqual(exhausted, 1)
    }),
  )

  it.effect("runDeliveryLifecycle 在租约失效时所有分支均折成 lease_lost", () =>
    Effect.gen(function* () {
      const lostComplete = yield* runDeliveryLifecycle({
        policy: { attempts: 1, maxAttempts: 3, backoffCapSeconds: 60 },
        execute: Effect.succeed({ kind: "succeeded" as const, value: "done" }),
        exhaust: Effect.succeed(true),
        complete: () => Effect.succeed(false),
        fail: () => Effect.succeed(true),
      })
      assert.deepStrictEqual(lostComplete, { kind: "lease_lost" })

      const lostRetry = yield* runDeliveryLifecycle({
        policy: { attempts: 1, maxAttempts: 3, backoffCapSeconds: 60 },
        execute: Effect.succeed({ kind: "failed" as const, failure: "http_503", retryable: true }),
        exhaust: Effect.succeed(true),
        complete: () => Effect.succeed(true),
        fail: () => Effect.succeed(false),
      })
      assert.deepStrictEqual(lostRetry, { kind: "lease_lost" })

      const lostExhaust = yield* runDeliveryLifecycle({
        policy: { attempts: 4, maxAttempts: 3, backoffCapSeconds: 60 },
        execute: Effect.succeed({ kind: "succeeded" as const, value: "done" }),
        exhaust: Effect.succeed(false),
        complete: () => Effect.succeed(true),
        fail: () => Effect.succeed(true),
      })
      assert.deepStrictEqual(lostExhaust, { kind: "lease_lost" })
    }),
  )
})
