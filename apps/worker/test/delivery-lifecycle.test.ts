import { assert, describe, it } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"
import { initialTransition, transition } from "xstate"

import { deliveryLifecycleMachine, runDeliveryLifecycle } from "../src/queue/delivery-lifecycle.ts"

const positiveInt = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 40 }))
const extraPositiveInt = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 20 }))
const extraNonNegativeInt = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 20 }))
const hugeAttempts = Schema.Int.check(Schema.isBetween({ minimum: 1024, maximum: 2048 }))
const capSeconds = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 3600 }))
const settledFlag = Schema.Boolean

describe("投递生命周期状态机与执行器", () => {
  it.effect.prop(
    "预算不足时直接耗尽，只结算 exhaust",
    {
      maxAttempts: positiveInt,
      extra: extraPositiveInt,
      settled: settledFlag,
    },
    ({ maxAttempts, extra, settled }) =>
      Effect.gen(function* () {
        const attempts = maxAttempts + extra
        const [initial] = initialTransition(deliveryLifecycleMachine, {
          attempts,
          maxAttempts,
          backoffCapSeconds: 60,
        })
        const context = `attempts=${attempts} maxAttempts=${maxAttempts}`
        assert.strictEqual(initial.value, "settlingExhausted", context)
        const [done] = transition(deliveryLifecycleMachine, initial, {
          type: settled ? "SETTLED" : "LEASE_LOST",
        })
        assert.strictEqual(done.value, settled ? "exhausted" : "leaseLost", context)
        assert.strictEqual(done.status, "done", context)

        const calls: string[] = []
        const outcome = yield* runDeliveryLifecycle({
          policy: { attempts, maxAttempts, backoffCapSeconds: 60 },
          execute: Effect.sync(() => {
            calls.push("execute")
            return { kind: "succeeded", value: "ok" } as const
          }),
          exhaust: Effect.sync(() => {
            calls.push("exhaust")
            return settled
          }),
          complete: () =>
            Effect.sync(() => {
              calls.push("complete")
              return settled
            }),
          fail: () =>
            Effect.sync(() => {
              calls.push("fail")
              return settled
            }),
        })

        assert.deepStrictEqual(calls, ["exhaust"], context)
        assert.deepStrictEqual(
          outcome,
          settled ? { kind: "exhausted" } : { kind: "lease_lost" },
          context,
        )
      }),
  )

  it.effect.prop(
    "预算内执行成功时调用 execute 与 complete，最后一次也返回 completed",
    { attempts: positiveInt, extra: extraNonNegativeInt },
    ({ attempts, extra }) =>
      Effect.gen(function* () {
        const maxAttempts = attempts + extra
        const [initial] = initialTransition(deliveryLifecycleMachine, {
          attempts,
          maxAttempts,
          backoffCapSeconds: 60,
        })
        assert.strictEqual(initial.value, "executing")
        const [settling] = transition(deliveryLifecycleMachine, initial, { type: "SUCCEEDED" })
        assert.strictEqual(settling.value, "settlingComplete")
        const [done] = transition(deliveryLifecycleMachine, settling, { type: "SETTLED" })
        assert.strictEqual(done.value, "completed")
        assert.strictEqual(done.status, "done")
        const calls: string[] = []
        const outcome = yield* runDeliveryLifecycle({
          policy: { attempts, maxAttempts, backoffCapSeconds: 60 },
          execute: Effect.sync(() => {
            calls.push("execute")
            return { kind: "succeeded", value: "ok" } as const
          }),
          exhaust: Effect.sync(() => {
            calls.push("exhaust")
            return true
          }),
          complete: (value) =>
            Effect.sync(() => {
              calls.push(`complete:${value}`)
              return true
            }),
          fail: () =>
            Effect.sync(() => {
              calls.push("fail")
              return true
            }),
        })

        assert.deepStrictEqual(calls, ["execute", "complete:ok"])
        assert.deepStrictEqual(outcome, { kind: "completed", value: "ok" })
      }),
  )

  it.effect.prop(
    "成功后的结算失败返回 lease_lost",
    { attempts: positiveInt, extra: extraNonNegativeInt },
    ({ attempts, extra }) =>
      Effect.gen(function* () {
        const maxAttempts = attempts + extra
        const [initial] = initialTransition(deliveryLifecycleMachine, {
          attempts,
          maxAttempts,
          backoffCapSeconds: 60,
        })
        assert.strictEqual(initial.value, "executing")
        const [settling] = transition(deliveryLifecycleMachine, initial, { type: "SUCCEEDED" })
        const [done] = transition(deliveryLifecycleMachine, settling, { type: "LEASE_LOST" })
        assert.strictEqual(done.value, "leaseLost")
        assert.strictEqual(done.status, "done")

        const calls: string[] = []
        const outcome = yield* runDeliveryLifecycle({
          policy: { attempts, maxAttempts, backoffCapSeconds: 60 },
          execute: Effect.sync(() => {
            calls.push("execute")
            return { kind: "succeeded", value: "ok" } as const
          }),
          exhaust: Effect.sync(() => {
            calls.push("exhaust")
            return false
          }),
          complete: () =>
            Effect.sync(() => {
              calls.push("complete")
              return false
            }),
          fail: () =>
            Effect.sync(() => {
              calls.push("fail")
              return false
            }),
        })

        assert.deepStrictEqual(calls, ["execute", "complete"])
        assert.deepStrictEqual(outcome, { kind: "lease_lost" })
      }),
  )

  it.prop(
    "极大 attempts 导致指数溢出时，退避仍为上限内的有限整数",
    { attempts: hugeAttempts, backoffCapSeconds: capSeconds, settled: settledFlag },
    ({ attempts, backoffCapSeconds, settled }) => {
      const [initial] = initialTransition(deliveryLifecycleMachine, {
        attempts,
        maxAttempts: attempts + 1,
        backoffCapSeconds,
      })
      assert.strictEqual(initial.value, "executing")
      const [settling] = transition(deliveryLifecycleMachine, initial, {
        type: "FAILED",
        retryable: true,
      })
      assert.strictEqual(settling.value, "settlingRetry")
      const delay = Option.getOrThrow(settling.context.retryAfterSeconds)
      assert.isTrue(Number.isSafeInteger(delay))
      assert.isAtLeast(delay, 1)
      assert.isAtMost(delay, backoffCapSeconds)
      assert.strictEqual(delay, backoffCapSeconds)
      const [done] = transition(deliveryLifecycleMachine, settling, {
        type: settled ? "SETTLED" : "LEASE_LOST",
      })
      assert.strictEqual(done.value, settled ? "retried" : "leaseLost")
      assert.strictEqual(done.status, "done")
    },
  )

  it.effect.prop(
    "可重试失败且有额度时按 min(cap, 2**attempts) 退避",
    {
      attempts: positiveInt,
      extra: extraPositiveInt,
      backoffCapSeconds: capSeconds,
      settled: settledFlag,
    },
    ({ attempts, extra, backoffCapSeconds, settled }) =>
      Effect.gen(function* () {
        const maxAttempts = attempts + extra
        const expectedBackoff = Math.min(backoffCapSeconds, 2 ** attempts)
        const context = `attempts=${attempts} maxAttempts=${maxAttempts} cap=${backoffCapSeconds}`

        const [initial] = initialTransition(deliveryLifecycleMachine, {
          attempts,
          maxAttempts,
          backoffCapSeconds,
        })
        const [settling] = transition(deliveryLifecycleMachine, initial, {
          type: "FAILED",
          retryable: true,
        })
        assert.strictEqual(settling.value, "settlingRetry", context)
        assert.deepStrictEqual(
          settling.context.retryAfterSeconds,
          Option.some(expectedBackoff),
          context,
        )
        const [done] = transition(deliveryLifecycleMachine, settling, {
          type: settled ? "SETTLED" : "LEASE_LOST",
        })
        assert.strictEqual(done.value, settled ? "retried" : "leaseLost", context)
        assert.strictEqual(done.status, "done", context)

        const calls: string[] = []
        let retryAfter: Option.Option<number> = Option.none()
        const outcome = yield* runDeliveryLifecycle({
          policy: { attempts, maxAttempts, backoffCapSeconds },
          execute: Effect.sync(() => {
            calls.push("execute")
            return { kind: "failed", failure: "http_503", retryable: true } as const
          }),
          exhaust: Effect.sync(() => {
            calls.push("exhaust")
            return settled
          }),
          complete: () =>
            Effect.sync(() => {
              calls.push("complete")
              return settled
            }),
          fail: (_failure, retry) =>
            Effect.sync(() => {
              calls.push("fail")
              retryAfter = retry
              return settled
            }),
        })

        assert.deepStrictEqual(calls, ["execute", "fail"], context)
        assert.deepStrictEqual(retryAfter, Option.some(expectedBackoff), context)
        const expectedOutcome: typeof outcome = settled
          ? { kind: "retried", failure: "http_503", retryAfterSeconds: expectedBackoff }
          : { kind: "lease_lost" }
        assert.deepStrictEqual(outcome, expectedOutcome, context)
      }),
  )

  it.effect.prop(
    "不可重试失败直接失败且不携带退避",
    { attempts: positiveInt, extra: extraPositiveInt, settled: settledFlag },
    ({ attempts, extra, settled }) =>
      Effect.gen(function* () {
        const maxAttempts = attempts + extra
        const context = `attempts=${attempts} maxAttempts=${maxAttempts}`

        const [initial] = initialTransition(deliveryLifecycleMachine, {
          attempts,
          maxAttempts,
          backoffCapSeconds: 60,
        })
        const [settling] = transition(deliveryLifecycleMachine, initial, {
          type: "FAILED",
          retryable: false,
        })
        assert.strictEqual(settling.value, "settlingFailed", context)
        assert.isTrue(Option.isNone(settling.context.retryAfterSeconds), context)
        const [done] = transition(deliveryLifecycleMachine, settling, {
          type: settled ? "SETTLED" : "LEASE_LOST",
        })
        assert.strictEqual(done.value, settled ? "failed" : "leaseLost", context)
        assert.strictEqual(done.status, "done", context)

        const calls: string[] = []
        let retryAfter: Option.Option<number> = Option.some(99)
        const outcome = yield* runDeliveryLifecycle({
          policy: { attempts, maxAttempts, backoffCapSeconds: 60 },
          execute: Effect.sync(() => {
            calls.push("execute")
            return { kind: "failed", failure: "http_400", retryable: false } as const
          }),
          exhaust: Effect.sync(() => {
            calls.push("exhaust")
            return settled
          }),
          complete: () =>
            Effect.sync(() => {
              calls.push("complete")
              return settled
            }),
          fail: (_failure, retry) =>
            Effect.sync(() => {
              calls.push("fail")
              retryAfter = retry
              return settled
            }),
        })

        assert.deepStrictEqual(calls, ["execute", "fail"], context)
        assert.isTrue(Option.isNone(retryAfter), context)
        assert.deepStrictEqual(
          outcome,
          settled ? { kind: "failed", failure: "http_400" } : { kind: "lease_lost" },
          context,
        )
      }),
  )

  it.effect.prop(
    "达到最大次数后可重试失败也不再重试",
    { attempts: positiveInt, settled: settledFlag },
    ({ attempts, settled }) =>
      Effect.gen(function* () {
        const context = `attempts=${attempts} maxAttempts=${attempts}`

        const [initial] = initialTransition(deliveryLifecycleMachine, {
          attempts,
          maxAttempts: attempts,
          backoffCapSeconds: 60,
        })
        const [settling] = transition(deliveryLifecycleMachine, initial, {
          type: "FAILED",
          retryable: true,
        })
        assert.strictEqual(settling.value, "settlingFailed", context)
        assert.isTrue(Option.isNone(settling.context.retryAfterSeconds), context)
        const [done] = transition(deliveryLifecycleMachine, settling, {
          type: settled ? "SETTLED" : "LEASE_LOST",
        })
        assert.strictEqual(done.value, settled ? "failed" : "leaseLost", context)
        assert.strictEqual(done.status, "done", context)

        const calls: string[] = []
        const outcome = yield* runDeliveryLifecycle({
          policy: { attempts, maxAttempts: attempts, backoffCapSeconds: 60 },
          execute: Effect.sync(() => {
            calls.push("execute")
            return { kind: "failed", failure: "http_503", retryable: true } as const
          }),
          exhaust: Effect.sync(() => {
            calls.push("exhaust")
            return settled
          }),
          complete: () =>
            Effect.sync(() => {
              calls.push("complete")
              return settled
            }),
          fail: (_failure, retry) =>
            Effect.sync(() => {
              calls.push(`fail:${Option.isNone(retry)}`)
              return settled
            }),
        })

        assert.deepStrictEqual(calls, ["execute", "fail:true"], context)
        assert.deepStrictEqual(
          outcome,
          settled ? { kind: "failed", failure: "http_503" } : { kind: "lease_lost" },
          context,
        )
      }),
  )
})
