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

describe("告警规则求值", () => {
  it("new_issue 仅匹配 issue_created", () => {
    const rule = makeRule({ type: "new_issue" }, 0)

    const hit = expectSome(evalRule(rule, "issue_created", 1_700_000_000))
    assert.strictEqual(hit.observed, 1)
    assert.deepStrictEqual(hit.condition, { type: "new_issue" })
    assert.isTrue(Option.isNone(evalRule(rule, "issue_regressed", 1_700_000_000)))
    assert.isTrue(Option.isNone(evalRule(rule, "event_counted", 1_700_000_000, 100)))
  })

  it("regression 仅匹配 issue_regressed", () => {
    const rule = makeRule({ type: "regression" }, 0)

    const hit = expectSome(evalRule(rule, "issue_regressed", 1_700_000_000))
    assert.strictEqual(hit.observed, 1)
    assert.isTrue(Option.isNone(evalRule(rule, "issue_created", 1_700_000_000)))
    assert.isTrue(Option.isNone(evalRule(rule, "event_counted", 1_700_000_000, 100)))
  })

  it("event_frequency 严格大于阈值才触发", () => {
    const rule = makeRule({ type: "event_frequency", threshold: 5, window_seconds: 60 }, 0)

    assert.isTrue(Option.isNone(evalRule(rule, "event_counted", 1_700_000_000, 5)))
    const hit = expectSome(evalRule(rule, "event_counted", 1_700_000_000, 6))
    assert.strictEqual(hit.observed, 6)
    assert.deepStrictEqual(hit.condition, {
      type: "event_frequency",
      threshold: 5,
      window_seconds: 60,
    })
    assert.isTrue(Option.isNone(evalRule(rule, "issue_created", 1_700_000_000, 6)))
    assert.isTrue(Option.isNone(evalRule(rule, "issue_regressed", 1_700_000_000, 6)))
  })

  it("节流满 300 秒后放行", () => {
    const rule = makeRule({ type: "new_issue" }, 300)
    const firedAt = 1_700_000_000

    assert.isTrue(
      Option.isNone(evalRule(rule, "issue_created", firedAt + 299, 1, Option.some(firedAt))),
    )
    const hit = expectSome(evalRule(rule, "issue_created", firedAt + 300, 1, Option.some(firedAt)))
    assert.strictEqual(hit.observed, 1)
  })

  it("时钟回拨仍处于节流期", () => {
    const rule = makeRule({ type: "new_issue" }, 300)
    const firedAt = 1_700_000_000

    assert.isTrue(
      Option.isNone(evalRule(rule, "issue_created", firedAt - 10, 1, Option.some(firedAt))),
    )
  })

  it("首次触发不受节流限制", () => {
    const rule = makeRule({ type: "new_issue" }, 300)

    const hit = expectSome(evalRule(rule, "issue_created", 1_700_000_000))
    assert.strictEqual(hit.observed, 1)
  })

  it("环境不符不触发", () => {
    const rule = makeRule({ type: "new_issue" }, 0, Option.some("production"))

    assert.isTrue(
      Option.isSome(
        evalRule(rule, "issue_created", 1_700_000_000, 1, Option.none(), Option.some("production")),
      ),
    )
    assert.isTrue(
      Option.isNone(
        evalRule(rule, "issue_created", 1_700_000_000, 1, Option.none(), Option.some("staging")),
      ),
    )
    assert.isTrue(Option.isNone(evalRule(rule, "issue_created", 1_700_000_000)))
  })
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
    "生命周期条件只命中对应事件且 observed 恒为 1",
    { conditionType: LifecycleConditionSchema, eventsInWindow: nonNegInt, now: baseTime },
    ({ conditionType, eventsInWindow, now }) => {
      const rule = makeRule({ type: conditionType }, 60)
      const matchType: Occurrence["type"] =
        conditionType === "new_issue" ? "issue_created" : "issue_regressed"
      const ignored: readonly Occurrence["type"][] =
        conditionType === "new_issue"
          ? ["event_counted", "issue_regressed"]
          : ["issue_created", "event_counted"]
      const context = `${conditionType} events=${eventsInWindow} now=${now}`

      const hit = expectSome(evalRule(rule, matchType, now, eventsInWindow), context)
      assert.strictEqual(hit.observed, 1, context)
      assert.deepStrictEqual(hit.condition, rule.condition, context)
      for (const other of ignored) {
        assert.isTrue(
          Option.isNone(evalRule(rule, other, now, eventsInWindow)),
          `${context} ${other}`,
        )
      }
    },
  )

  it.prop(
    "计数小于阈值不触发",
    { events: nonNegInt, gap: positiveInt, windowSeconds: positiveInt, now: baseTime },
    ({ events, gap, windowSeconds, now }) => {
      const threshold = events + gap
      const rule = makeRule(
        { type: "event_frequency", threshold, window_seconds: windowSeconds },
        0,
      )
      assert.isTrue(
        Option.isNone(evalRule(rule, "event_counted", now, events)),
        `threshold=${threshold} events=${events} window=${windowSeconds}`,
      )
    },
  )

  it.prop(
    "计数等于阈值不触发",
    {
      threshold: nonNegInt,
      windowSeconds: positiveInt,
      now: baseTime,
    },
    ({ threshold, windowSeconds, now }) => {
      const rule = makeRule(
        { type: "event_frequency", threshold, window_seconds: windowSeconds },
        0,
      )

      assert.isTrue(
        Option.isNone(evalRule(rule, "event_counted", now, threshold)),
        `threshold=${threshold} window=${windowSeconds}`,
      )
    },
  )

  it.prop(
    "计数大于阈值触发，继续增加仍触发且 observed 等于计数",
    {
      threshold: nonNegInt,
      windowSeconds: positiveInt,
      extra: positiveInt,
      increment: positiveInt,
      now: baseTime,
    },
    ({ threshold, windowSeconds, extra, increment, now }) => {
      const rule = makeRule(
        { type: "event_frequency", threshold, window_seconds: windowSeconds },
        0,
      )
      const events = threshold + extra
      const context = `threshold=${threshold} events=${events} window=${windowSeconds}`

      const hit = expectSome(evalRule(rule, "event_counted", now, events), context)
      assert.strictEqual(hit.observed, events, context)
      assert.deepStrictEqual(hit.condition, rule.condition, context)
      const higher = expectSome(
        evalRule(rule, "event_counted", now, events + increment),
        `${context} increment=${increment}`,
      )
      assert.strictEqual(higher.observed, events + increment, context)
      for (const other of ["issue_created", "issue_regressed"] as const) {
        assert.isTrue(Option.isNone(evalRule(rule, other, now, events)), `${context} ${other}`)
      }
    },
  )

  it.prop(
    "任意时间差下节流期内不触发，到边界及更晚时刻放行",
    { throttleSeconds: nonNegInt, firedAt: baseTime, delta: wideDelta, extra: nonNegInt },
    ({ throttleSeconds, firedAt, delta, extra }) => {
      const rule = makeRule({ type: "new_issue" }, throttleSeconds)
      const context = `throttle=${throttleSeconds} firedAt=${firedAt} delta=${delta} extra=${extra}`
      const result = evalRule(rule, "issue_created", firedAt + delta, 1, Option.some(firedAt))

      if (delta < throttleSeconds) {
        assert.isTrue(Option.isNone(result), context)
      } else {
        assert.isTrue(Option.isSome(result), context)
        assert.isTrue(
          Option.isSome(
            evalRule(rule, "issue_created", firedAt + delta + extra, 1, Option.some(firedAt)),
          ),
          `更晚时刻保持放行：${context}`,
        )
      }
      assert.isTrue(
        Option.isNone(
          evalRule(rule, "issue_created", firedAt + throttleSeconds - 1, 1, Option.some(firedAt)),
        ),
        `差 1 秒仍处节流期：${context}`,
      )
      assert.isTrue(
        Option.isNone(evalRule(rule, "issue_created", firedAt - 1, 1, Option.some(firedAt))),
        `时钟回拨：${context}`,
      )
      assert.isTrue(
        Option.isSome(
          evalRule(rule, "issue_created", firedAt + throttleSeconds, 1, Option.some(firedAt)),
        ),
        `恰好到达节流边界：${context}`,
      )
      assert.isTrue(
        Option.isSome(
          evalRule(
            rule,
            "issue_created",
            firedAt + throttleSeconds + extra,
            1,
            Option.some(firedAt),
          ),
        ),
        `更晚时刻保持放行：${context}`,
      )
    },
  )
})
