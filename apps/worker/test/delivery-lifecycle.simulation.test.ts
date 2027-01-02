import { assert, describe, it } from "@effect/vitest"
import { runSimulations, simulationSeeds } from "@watchpost/testing/simulation"
import { Effect, Option } from "effect"

import { runDeliveryLifecycle, type DeliveryExecution } from "../src/queue/delivery-lifecycle.ts"

const MAX_LEASES = 64

const sampleExecution = (roll: number): DeliveryExecution<string, string> => {
  if (roll < 0.35) return { kind: "succeeded", value: "delivered" }
  if (roll < 0.8) return { kind: "failed", failure: "http_503", retryable: true }
  return { kind: "failed", failure: "http_400", retryable: false }
}

describe("投递生命周期确定性模拟", () => {
  it("跨租约、租约丢失与退避重排在任意执行结果流下保持结算语义与退避上界", () => {
    runSimulations({
      name: "delivery-lifecycle-leases",
      seeds: simulationSeeds(32),
      startSeconds: 1_700_000_000,
      run: (simulation) => {
        const maxAttempts = simulation.random.nextRange(1, 6)
        const backoffCapSeconds = simulation.random.nextRange(1, 3_600)
        let attempts = 0
        let terminal = false

        for (let leaseIndex = 0; leaseIndex < MAX_LEASES; leaseIndex += 1) {
          const leases = leaseIndex + 1
          attempts += 1
          const currentAttempt = attempts
          const leaseFails = simulation.random.nextBool(0.1)
          const executionRoll = simulation.random.nextUint32() / 0x100000000
          const execution = sampleExecution(executionRoll)

          const calls: string[] = []
          let observedRetryAfter: Option.Option<number> = Option.none()

          const outcome = Effect.runSync(
            runDeliveryLifecycle({
              policy: { attempts: currentAttempt, maxAttempts, backoffCapSeconds },
              execute: Effect.sync(() => {
                calls.push("execute")
                return execution
              }),
              exhaust: Effect.sync(() => {
                calls.push("exhaust")
                return !leaseFails
              }),
              complete: () =>
                Effect.sync(() => {
                  calls.push("complete")
                  return !leaseFails
                }),
              fail: (_failure, retryAfter) =>
                Effect.sync(() => {
                  calls.push("fail")
                  observedRetryAfter = retryAfter
                  return !leaseFails
                }),
            }),
          )

          simulation.record(
            `lease=${leases} attempts=${currentAttempt}/${maxAttempts} calls=${calls.join(",")} outcome=${outcome.kind}`,
          )

          if (currentAttempt > maxAttempts) {
            assert.deepStrictEqual(calls, ["exhaust"], "超出预算的租约只能结算为耗尽")
          } else {
            const expectedSettle = execution.kind === "succeeded" ? "complete" : "fail"
            assert.deepStrictEqual(calls, ["execute", expectedSettle], "每次租约只能执行后单一结算")
          }

          if (outcome.kind === "lease_lost") {
            assert.strictEqual(leaseFails, true, "仅租约结算失败会产生 lease_lost")
            simulation.clock.advance(simulation.random.nextRange(1, 60))
            continue
          }

          assert.strictEqual(leaseFails, false, "租约结算成功时不得返回 lease_lost")

          if (outcome.kind === "exhausted") {
            assert.isAbove(currentAttempt, maxAttempts)
            terminal = true
            break
          }
          if (outcome.kind === "completed") {
            assert.isAtMost(currentAttempt, maxAttempts)
            assert.deepStrictEqual(execution, { kind: "succeeded", value: "delivered" })
            terminal = true
            break
          }
          if (outcome.kind === "failed") {
            assert.isAtMost(currentAttempt, maxAttempts)
            assert.strictEqual(execution.kind, "failed")
            assert.isTrue(
              execution.kind === "failed" &&
                (!execution.retryable || currentAttempt >= maxAttempts),
              "终态失败仅来自不可重试或预算耗尽",
            )
            assert.isTrue(Option.isNone(observedRetryAfter), "终态失败不得携带退避秒数")
            terminal = true
            break
          }

          assert.strictEqual(outcome.kind, "retried")
          assert.isBelow(currentAttempt, maxAttempts)
          assert.isTrue(execution.kind === "failed" && execution.retryable)
          const expectedBackoff = Math.min(backoffCapSeconds, 2 ** currentAttempt)
          assert.isTrue(Option.isSome(observedRetryAfter), "可重试失败必须返回退避秒数")
          assert.isTrue(
            Option.isSome(observedRetryAfter) && observedRetryAfter.value === expectedBackoff,
          )
          assert.strictEqual(outcome.retryAfterSeconds, expectedBackoff)
          assert.isAtLeast(outcome.retryAfterSeconds, 1)
          assert.isAtMost(outcome.retryAfterSeconds, backoffCapSeconds)
          assert.isTrue(Number.isSafeInteger(outcome.retryAfterSeconds))
          simulation.clock.advance(outcome.retryAfterSeconds)
        }

        assert.isTrue(terminal, `投递在 ${MAX_LEASES} 次租约内必须进入终态`)
        assert.isAtLeast(attempts, 1)
      },
    })
  })
})
