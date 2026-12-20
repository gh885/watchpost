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
const boundaryOffset = Schema.Literals([-1, 0, 1])
const wideDelta = Schema.Int.check(Schema.isBetween({ minimum: -3_600, maximum: 200_000 }))
const countProbeSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("boundary"), offset: boundaryOffset }),
  Schema.Struct({ kind: Schema.Literal("wide"), value: nonNegInt }),
])
const deltaProbeSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("boundary"), offset: boundaryOffset }),
  Schema.Struct({
    kind: Schema.Literal("skew"),
    delta: Schema.Int.check(Schema.isBetween({ minimum: -3_600, maximum: 0 })),
  }),
  Schema.Struct({ kind: Schema.Literal("wide"), delta: wideDelta }),
])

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
      for (const other of ignored) {
        assert.isTrue(Option.isNone(evalRule(rule, other, now, eventsInWindow)))
      }
    })
  }

  it.prop(
    "event_frequency 在临界点与全值域遵循严格大于阈值、对计数单调，且仅响应 event_counted",
    {
      threshold: nonNegInt,
      windowSeconds: positiveInt,
      probe: countProbeSchema,
      extra: positiveInt,
      now: baseTime,
    },
    ({ threshold, windowSeconds, probe, extra, now }) => {
      const rule = makeRule(
        { type: "event_frequency", threshold, window_seconds: windowSeconds },
        0,
      )
      const eventsInWindow =
        probe.kind === "boundary" ? Math.max(0, threshold + probe.offset) : probe.value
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
      probe: deltaProbeSchema,
      extra: positiveInt,
    },
    ({ throttleSeconds, firedAt, probe, extra }) => {
      const rule = makeRule({ type: "new_issue" }, throttleSeconds)
      const delta =
        probe.kind === "boundary"
          ? throttleSeconds + probe.offset
          : probe.kind === "skew"
            ? probe.delta
            : probe.delta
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
