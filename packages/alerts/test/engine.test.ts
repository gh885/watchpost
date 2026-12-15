import { assert, describe, it } from "@effect/vitest"
import { EventIdSchema, type EventId } from "@watchpost/events/interfaces"
import { IssueIdSchema, type IssueId } from "@watchpost/issues/model"
import { ProjectIdSchema, type ProjectId } from "@watchpost/projects/model"
import { Option, Schema } from "effect"

import type { AlertRule, Occurrence } from "../src/alert-store.ts"
import { evaluate } from "../src/engine.ts"
import { AlertRuleIdSchema, type AlertCondition, type AlertRuleId } from "../src/model.ts"

const ruleId: AlertRuleId = Option.getOrThrow(
  Schema.decodeOption(AlertRuleIdSchema)("019845e1-682f-4b02-a706-3b2422d13e10"),
)
const projectId: ProjectId = Option.getOrThrow(Schema.decodeOption(ProjectIdSchema)("101"))
const issueId: IssueId = Option.getOrThrow(
  Schema.decodeOption(IssueIdSchema)("019845e1-682f-4b02-a706-3b2422d13e11"),
)
const eventId: EventId = Option.getOrThrow(
  Schema.decodeOption(EventIdSchema)("00000000000000000000000000000001"),
)

const makeRule = (condition: AlertCondition, throttleSeconds = 300): AlertRule => ({
  id: ruleId,
  project_id: projectId,
  name: "测试告警规则",
  condition,
  throttle_seconds: throttleSeconds,
  enabled: true,
  actions: [{ type: "webhook", url: "https://example.invalid/hook" }],
  created_at: 1_700_000_000,
})

const makeOccurrence = (type: Occurrence["type"]): Occurrence => ({
  type,
  issueId,
  eventId,
})

const nonNegInt = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100_000 }))
const positiveInt = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100_000 }))
const baseTime = Schema.Int.check(
  Schema.isBetween({ minimum: 1_700_000_000, maximum: 1_800_000_000 }),
)

describe("告警求值引擎不变量", () => {
  it.prop(
    "new_issue 仅对 issue_created 命中且 observed 恒为 1",
    {
      eventsInWindow: nonNegInt,
      now: baseTime,
    },
    ({ eventsInWindow, now }) => {
      const rule = makeRule({ type: "new_issue" }, 60)
      const created = evaluate({
        rule,
        occurrence: makeOccurrence("issue_created"),
        eventsInWindow,
        lastFiredAt: Option.none(),
        now,
      })
      assert.isTrue(Option.isSome(created))
      if (Option.isSome(created)) {
        assert.strictEqual(created.value.observed, 1)
        assert.deepStrictEqual(created.value.condition, rule.condition)
      }

      assert.isTrue(
        Option.isNone(
          evaluate({
            rule,
            occurrence: makeOccurrence("event_counted"),
            eventsInWindow,
            lastFiredAt: Option.none(),
            now,
          }),
        ),
      )
      assert.isTrue(
        Option.isNone(
          evaluate({
            rule,
            occurrence: makeOccurrence("issue_regressed"),
            eventsInWindow,
            lastFiredAt: Option.none(),
            now,
          }),
        ),
      )
    },
  )

  it.prop(
    "regression 仅对 issue_regressed 命中且 observed 恒为 1",
    {
      eventsInWindow: nonNegInt,
      now: baseTime,
    },
    ({ eventsInWindow, now }) => {
      const rule = makeRule({ type: "regression" }, 60)
      const regressed = evaluate({
        rule,
        occurrence: makeOccurrence("issue_regressed"),
        eventsInWindow,
        lastFiredAt: Option.none(),
        now,
      })
      assert.isTrue(Option.isSome(regressed))
      if (Option.isSome(regressed)) {
        assert.strictEqual(regressed.value.observed, 1)
        assert.deepStrictEqual(regressed.value.condition, rule.condition)
      }

      assert.isTrue(
        Option.isNone(
          evaluate({
            rule,
            occurrence: makeOccurrence("issue_created"),
            eventsInWindow,
            lastFiredAt: Option.none(),
            now,
          }),
        ),
      )
      assert.isTrue(
        Option.isNone(
          evaluate({
            rule,
            occurrence: makeOccurrence("event_counted"),
            eventsInWindow,
            lastFiredAt: Option.none(),
            now,
          }),
        ),
      )
    },
  )

  it.prop(
    "event_frequency 遵循严格大于阈值语义，且仅响应 event_counted",
    {
      threshold: nonNegInt,
      windowSeconds: positiveInt,
      eventsInWindow: nonNegInt,
      now: baseTime,
    },
    ({ threshold, windowSeconds, eventsInWindow, now }) => {
      const rule = makeRule(
        { type: "event_frequency", threshold, window_seconds: windowSeconds },
        0,
      )
      const counted = evaluate({
        rule,
        occurrence: makeOccurrence("event_counted"),
        eventsInWindow,
        lastFiredAt: Option.none(),
        now,
      })
      if (eventsInWindow > threshold) {
        assert.isTrue(Option.isSome(counted), "窗口内次数严格大于阈值时必须命中")
        if (Option.isSome(counted)) {
          assert.strictEqual(counted.value.observed, eventsInWindow)
          assert.deepStrictEqual(counted.value.condition, rule.condition)
        }
      } else {
        assert.isTrue(Option.isNone(counted), "窗口内次数小于等于阈值时不得命中")
      }

      assert.isTrue(
        Option.isNone(
          evaluate({
            rule,
            occurrence: makeOccurrence("issue_created"),
            eventsInWindow: threshold + 10,
            lastFiredAt: Option.none(),
            now,
          }),
        ),
      )
      assert.isTrue(
        Option.isNone(
          evaluate({
            rule,
            occurrence: makeOccurrence("issue_regressed"),
            eventsInWindow: threshold + 10,
            lastFiredAt: Option.none(),
            now,
          }),
        ),
      )
    },
  )

  it.prop(
    "节流窗口采用左闭右开边界：间隔严格小于 throttle_seconds 抑制，达到或超过放行",
    {
      throttleSeconds: positiveInt,
      firedAt: baseTime,
      delta: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 200_000 })),
    },
    ({ throttleSeconds, firedAt, delta }) => {
      const rule = makeRule({ type: "new_issue" }, throttleSeconds)
      const result = evaluate({
        rule,
        occurrence: makeOccurrence("issue_created"),
        eventsInWindow: 1,
        lastFiredAt: Option.some(firedAt),
        now: firedAt + delta,
      })
      if (delta < throttleSeconds) {
        assert.isTrue(Option.isNone(result), "处于节流期内不得再次触发")
      } else {
        assert.isTrue(Option.isSome(result), "达到节流间隔边界后应允许触发")
      }
    },
  )

  it("throttle_seconds 为 0 时即使同秒也不节流，event_frequency 阈值边界严格大于", () => {
    const zeroThrottle = makeRule({ type: "event_frequency", threshold: 0, window_seconds: 60 }, 0)
    const atBoundary = evaluate({
      rule: zeroThrottle,
      occurrence: makeOccurrence("event_counted"),
      eventsInWindow: 0,
      lastFiredAt: Option.some(1_700_000_500),
      now: 1_700_000_500,
    })
    assert.isTrue(Option.isNone(atBoundary), "threshold=0 且 eventsInWindow=0 时不得命中")

    const aboveBoundary = evaluate({
      rule: zeroThrottle,
      occurrence: makeOccurrence("event_counted"),
      eventsInWindow: 1,
      lastFiredAt: Option.some(1_700_000_500),
      now: 1_700_000_500,
    })
    assert.isTrue(Option.isSome(aboveBoundary), "throttle=0 且超过阈值时同秒也应放行")
  })
})
