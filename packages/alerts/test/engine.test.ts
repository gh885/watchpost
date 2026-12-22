import { assert, describe, it } from "@effect/vitest"
import { EventIdSchema } from "@watchpost/events/interfaces"
import { IssueIdSchema } from "@watchpost/issues"
import { ProjectIdSchema } from "@watchpost/projects"
import { expectSome, makeDecoder } from "@watchpost/testing/effect"
import { Option, Schema } from "effect"

import { evaluate } from "../src/rule/engine.ts"
import {
  AlertRuleIdSchema,
  type AlertCondition,
  type AlertRule,
  type Occurrence,
} from "../src/rule/model.ts"

const ruleId = makeDecoder(AlertRuleIdSchema)("00000000-0000-4000-8000-00000000000a")
const projectId = makeDecoder(ProjectIdSchema)("101")
const issueId = makeDecoder(IssueIdSchema)("00000000-0000-4000-8000-00000000000b")
const eventId = makeDecoder(EventIdSchema)("00000000000000000000000000000001")

const makeRule = (
  condition: AlertCondition,
  throttleSeconds = 300,
  environment: Option.Option<string> = Option.none(),
): AlertRule => ({
  id: ruleId,
  project_id: projectId,
  name: "测试告警规则",
  environment,
  condition,
  throttle_seconds: throttleSeconds,
  enabled: true,
  actions: [{ type: "webhook", url: "https://example.invalid/hook" }],
  created_at: 1_700_000_000,
})

const evalRule = (
  rule: AlertRule,
  type: Occurrence["type"],
  now: number,
  eventsInWindow = 1,
  lastFiredAt: Option.Option<number> = Option.none(),
  environment: Option.Option<string> = Option.none(),
) =>
  evaluate({
    rule,
    occurrence: { type, issueId, eventId, environment },
    eventsInWindow,
    lastFiredAt,
    now,
  })

const nonNegInt = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100_000 }))
const positiveInt = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100_000 }))
const baseTime = Schema.Int.check(
  Schema.isBetween({ minimum: 1_700_000_000, maximum: 1_800_000_000 }),
)
const wideDelta = Schema.Int.check(Schema.isBetween({ minimum: -3_600, maximum: 200_000 }))
const LifecycleConditionSchema = Schema.Literals(["new_issue", "regression"])

describe("告警求值引擎不变量", () => {
  it.prop(
    "new_issue 与 regression 仅匹配各自生命周期事实且 observed 恒为 1",
    { conditionType: LifecycleConditionSchema, eventsInWindow: nonNegInt, now: baseTime },
    ({ conditionType, eventsInWindow, now }) => {
      const rule = makeRule({ type: conditionType }, 60)
      const matchType: Occurrence["type"] =
        conditionType === "new_issue" ? "issue_created" : "issue_regressed"
      const ignored: readonly Occurrence["type"][] =
        conditionType === "new_issue"
          ? ["event_counted", "issue_regressed"]
          : ["issue_created", "event_counted"]

      const hit = expectSome(evalRule(rule, matchType, now, eventsInWindow))
      assert.strictEqual(hit.observed, 1)
      assert.deepStrictEqual(hit.condition, rule.condition)
      for (const other of ignored) {
        assert.isTrue(Option.isNone(evalRule(rule, other, now, eventsInWindow)))
      }
    },
  )

  it.prop(
    "event_frequency 在临界点与全值域遵循严格大于阈值、对计数单调，且仅响应 event_counted",
    {
      threshold: nonNegInt,
      windowSeconds: positiveInt,
      eventsInWindow: nonNegInt,
      extra: positiveInt,
      now: baseTime,
    },
    ({ threshold, windowSeconds, eventsInWindow, extra, now }) => {
      const rule = makeRule(
        { type: "event_frequency", threshold, window_seconds: windowSeconds },
        0,
      )
      const counted = evalRule(rule, "event_counted", now, eventsInWindow)

      if (eventsInWindow > threshold) {
        const hit = expectSome(counted, "窗口内次数严格大于阈值时必须命中")
        assert.strictEqual(hit.observed, eventsInWindow)
        assert.deepStrictEqual(hit.condition, rule.condition)
        const higher = expectSome(
          evalRule(rule, "event_counted", now, eventsInWindow + extra),
          "更大窗口计数必须保持命中单调性",
        )
        assert.strictEqual(higher.observed, eventsInWindow + extra)
      } else {
        assert.isTrue(Option.isNone(counted), "窗口内次数小于等于阈值时不得命中")
      }

      assert.isTrue(
        Option.isNone(evalRule(rule, "event_counted", now, threshold)),
        "恰好等于阈值时不得命中",
      )
      assert.strictEqual(
        expectSome(evalRule(rule, "event_counted", now, threshold + 1)).observed,
        threshold + 1,
      )
      for (const other of ["issue_created", "issue_regressed"] as const) {
        assert.isTrue(Option.isNone(evalRule(rule, other, now, threshold + 10)))
      }
    },
  )

  it.prop(
    "节流窗口采用左闭右开边界、容忍时钟回拨且对时间间隔单调",
    {
      throttleSeconds: nonNegInt,
      firedAt: baseTime,
      delta: wideDelta,
      extra: positiveInt,
    },
    ({ throttleSeconds, firedAt, delta, extra }) => {
      const rule = makeRule({ type: "new_issue" }, throttleSeconds)
      const res = evalRule(rule, "issue_created", firedAt + delta, 1, Option.some(firedAt))

      if (delta < throttleSeconds) {
        assert.isTrue(Option.isNone(res), "处于节流期内或时钟回拨时不得再次触发")
      } else {
        assert.isTrue(Option.isSome(res), "达到或超过节流间隔边界后应允许触发")
        assert.isTrue(
          Option.isSome(
            evalRule(rule, "issue_created", firedAt + delta + extra, 1, Option.some(firedAt)),
          ),
          "更晚时刻必须保持放行单调性",
        )
      }

      if (throttleSeconds > 0) {
        assert.isTrue(
          Option.isNone(
            evalRule(rule, "issue_created", firedAt + throttleSeconds - 1, 1, Option.some(firedAt)),
          ),
        )
      }
      assert.isTrue(
        Option.isSome(
          evalRule(rule, "issue_created", firedAt + throttleSeconds, 1, Option.some(firedAt)),
        ),
      )
    },
  )
})
