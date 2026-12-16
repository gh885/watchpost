import { assert, describe, it } from "@effect/vitest"
import { EventIdSchema } from "@watchpost/events/interfaces"
import { IssueIdSchema } from "@watchpost/issues"
import { ProjectIdSchema } from "@watchpost/projects"
import { expectSome } from "@watchpost/testing/effect"
import { hex32, testUuid } from "@watchpost/testing/ids"
import { makeDecoder } from "@watchpost/testing/schema"
import { Option, Schema } from "effect"

import { evaluate } from "../src/rule/engine.ts"
import {
  AlertRuleIdSchema,
  type AlertCondition,
  type AlertRule,
  type Occurrence,
} from "../src/rule/model.ts"

const ruleId = makeDecoder(AlertRuleIdSchema)(testUuid(10))
const projectId = makeDecoder(ProjectIdSchema)("101")
const issueId = makeDecoder(IssueIdSchema)(testUuid(11))
const eventId = makeDecoder(EventIdSchema)(hex32(1))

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

const evalRule = (
  rule: AlertRule,
  type: Occurrence["type"],
  now: number,
  eventsInWindow = 1,
  lastFiredAt: Option.Option<number> = Option.none(),
) => evaluate({ rule, occurrence: { type, issueId, eventId }, eventsInWindow, lastFiredAt, now })

const nonNegInt = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100_000 }))
const positiveInt = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100_000 }))
const baseTime = Schema.Int.check(
  Schema.isBetween({ minimum: 1_700_000_000, maximum: 1_800_000_000 }),
)

describe("告警求值引擎不变量", () => {
  for (const [title, condition, matchType, ignored] of [
    [
      "new_issue 仅对 issue_created 命中且 observed 恒为 1",
      { type: "new_issue" },
      "issue_created",
      ["event_counted", "issue_regressed"],
    ],
    [
      "regression 仅对 issue_regressed 命中且 observed 恒为 1",
      { type: "regression" },
      "issue_regressed",
      ["issue_created", "event_counted"],
    ],
  ] as const) {
    it.prop(title, { eventsInWindow: nonNegInt, now: baseTime }, ({ eventsInWindow, now }) => {
      const rule = makeRule(condition, 60)
      const hit = expectSome(evalRule(rule, matchType, now, eventsInWindow))
      assert.strictEqual(hit.observed, 1)
      assert.deepStrictEqual(hit.condition, rule.condition)
      for (const other of ignored)
        assert.isTrue(Option.isNone(evalRule(rule, other, now, eventsInWindow)))
    })
  }

  it.prop(
    "event_frequency 遵循严格大于阈值语义，且仅响应 event_counted",
    { threshold: nonNegInt, windowSeconds: positiveInt, eventsInWindow: nonNegInt, now: baseTime },
    ({ threshold, windowSeconds, eventsInWindow, now }) => {
      const rule = makeRule(
        { type: "event_frequency", threshold, window_seconds: windowSeconds },
        0,
      )
      const counted = evalRule(rule, "event_counted", now, eventsInWindow)
      if (eventsInWindow > threshold) {
        const hit = expectSome(counted, "窗口内次数严格大于阈值时必须命中")
        assert.strictEqual(hit.observed, eventsInWindow)
        assert.deepStrictEqual(hit.condition, rule.condition)
      } else {
        assert.isTrue(Option.isNone(counted), "窗口内次数小于等于阈值时不得命中")
      }
      for (const other of ["issue_created", "issue_regressed"] as const) {
        assert.isTrue(Option.isNone(evalRule(rule, other, now, threshold + 10)))
      }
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
      const res = evalRule(
        makeRule({ type: "new_issue" }, throttleSeconds),
        "issue_created",
        firedAt + delta,
        1,
        Option.some(firedAt),
      )
      if (delta < throttleSeconds) assert.isTrue(Option.isNone(res), "处于节流期内不得再次触发")
      else assert.isTrue(Option.isSome(res), "达到节流间隔边界后应允许触发")
    },
  )

  it("throttle_seconds 为 0 时即使同秒也不节流，event_frequency 阈值边界严格大于", () => {
    const zero = makeRule({ type: "event_frequency", threshold: 0, window_seconds: 60 }, 0)
    const t = 1_700_000_500
    assert.isTrue(
      Option.isNone(evalRule(zero, "event_counted", t, 0, Option.some(t))),
      "threshold=0 且 eventsInWindow=0 时不得命中",
    )
    assert.isTrue(
      Option.isSome(evalRule(zero, "event_counted", t, 1, Option.some(t))),
      "throttle=0 且超过阈值时同秒也应放行",
    )
  })
})
