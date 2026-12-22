import { assert, describe, it } from "@effect/vitest"
import { expectSome } from "@watchpost/testing/effect"
import { Effect, Option, Schema } from "effect"
import { initialTransition, transition } from "xstate"

import {
  deliveryLifecycleMachine,
  runDeliveryLifecycle,
  type DeliveryExecution,
} from "../src/delivery-lifecycle.ts"

const positiveInt = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 20 }))
const capSeconds = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 3600 }))
const attemptProbeSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("relative"), offset: Schema.Literals([-1, 0, 1]) }),
  Schema.Struct({
    kind: Schema.Literal("huge"),
    attempts: Schema.Int.check(Schema.isBetween({ minimum: 1024, maximum: 2048 })),
  }),
  Schema.Struct({ kind: Schema.Literal("wide"), attempts: positiveInt }),
])
const executionKindSchema = Schema.Literals(["succeeded", "failed_retryable", "failed_terminal"])

describe("投递生命周期状态机不变量", () => {
  it.prop(
    "预算边界与极大 attempts 下退避恒为有限整数、不超过上限且仅在 attempts < maxAttempts 且可重试时重试",
    {
      maxAttempts: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 2050 })),
      probe: attemptProbeSchema,
      backoffCapSeconds: capSeconds,
      retryable: Schema.Boolean,
      settled: Schema.Boolean,
    },
    ({ maxAttempts, probe, backoffCapSeconds, retryable, settled }) => {
      const attempts =
        probe.kind === "relative" ? Math.max(1, maxAttempts + probe.offset) : probe.attempts

      const [initial] = initialTransition(deliveryLifecycleMachine, {
        attempts,
        maxAttempts,
        backoffCapSeconds,
      })

      if (attempts > maxAttempts) {
        assert.strictEqual(initial.value, "settlingExhausted")
        const [done] = transition(deliveryLifecycleMachine, initial, {
          type: settled ? "SETTLED" : "LEASE_LOST",
        })
        assert.strictEqual(done.value, settled ? "exhausted" : "leaseLost")
        assert.strictEqual(done.status, "done")
        return
      }

      assert.strictEqual(initial.value, "executing")
      const [settling] = transition(deliveryLifecycleMachine, initial, {
        type: "FAILED",
        retryable,
      })
      const expectRetry = retryable && attempts < maxAttempts
      if (expectRetry) {
        assert.strictEqual(settling.value, "settlingRetry")
        const delay = expectSome(settling.context.retryAfterSeconds)
        assert.isTrue(Number.isFinite(delay), "即使 2**attempts 溢出也必须截断为有限退避秒数")
        assert.strictEqual(delay, Math.min(backoffCapSeconds, 2 ** attempts))
        assert.isAtLeast(delay, 1)
        assert.isAtMost(delay, backoffCapSeconds)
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

  it.effect.prop(
    "runDeliveryLifecycle 在任意预算与执行结果下严格守恒回调顺序、次数与终态语义",
    {
      maxAttempts: positiveInt,
      offset: Schema.Literals([-1, 0, 1]),
      backoffCapSeconds: capSeconds,
      executionKind: executionKindSchema,
      settled: Schema.Boolean,
    },
    ({ maxAttempts, offset, backoffCapSeconds, executionKind, settled }) =>
      Effect.gen(function* () {
        const attempts = Math.max(1, maxAttempts + offset)
        const calls: string[] = []
        let observedRetryAfter: Option.Option<number> = Option.none()

        const execution: DeliveryExecution<string, string> =
          executionKind === "succeeded"
            ? { kind: "succeeded", value: "ok" }
            : {
                kind: "failed",
                failure: "http_503",
                retryable: executionKind === "failed_retryable",
              }

        const outcome = yield* runDeliveryLifecycle({
          policy: { attempts, maxAttempts, backoffCapSeconds },
          execute: Effect.sync(() => {
            calls.push("execute")
            return execution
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
          fail: (_failure, retryAfter) =>
            Effect.sync(() => {
              calls.push("fail")
              observedRetryAfter = retryAfter
              return settled
            }),
        })

        if (attempts > maxAttempts) {
          assert.deepStrictEqual(calls, ["exhaust"])
          assert.deepStrictEqual(outcome, settled ? { kind: "exhausted" } : { kind: "lease_lost" })
          return
        }

        const expectedSettle = executionKind === "succeeded" ? "complete" : "fail"
        assert.deepStrictEqual(calls, ["execute", expectedSettle])

        if (!settled) {
          assert.deepStrictEqual(outcome, { kind: "lease_lost" })
          return
        }

        if (executionKind === "succeeded") {
          assert.deepStrictEqual(outcome, { kind: "completed", value: "ok" })
        } else if (executionKind === "failed_retryable" && attempts < maxAttempts) {
          assert.isTrue(Option.isSome(observedRetryAfter))
          assert.strictEqual(outcome.kind, "retried")
        } else {
          assert.isTrue(Option.isNone(observedRetryAfter))
          assert.deepStrictEqual(outcome, { kind: "failed", failure: "http_503" })
        }
      }),
  )
})
