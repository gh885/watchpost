import { assert, describe } from "@effect/vitest"
import { EventIdSchema, type EventId } from "@watchpost/events/interfaces"
import { IssueIdSchema, type IssueId } from "@watchpost/issues"
import { Db } from "@watchpost/postgres"
import { ProjectIdSchema } from "@watchpost/projects"
import { expectSome, makeDecoder } from "@watchpost/testing/effect"
import { inTx, withTestPostgresLayer } from "@watchpost/testing/postgres"
import { eq, sql } from "drizzle-orm"
import { Array as Arr, Effect, Layer, Option } from "effect"

import { alertStoreLayer, notificationOutboxLayer } from "../src/db/index.ts"
import { alertHits, alertRuleStates, notificationOutbox } from "../src/db/schema.ts"
import { NotificationOutbox } from "../src/outbox/service.ts"
import type { AlertRule } from "../src/rule/model.ts"
import { AlertStore } from "../src/rule/service.ts"

const alertsLayer = Layer.merge(alertStoreLayer, notificationOutboxLayer)

const projectId = makeDecoder(ProjectIdSchema)
const decodeIssueId = makeDecoder(IssueIdSchema)
const decodeEventId = makeDecoder(EventIdSchema)

const issueId = (index: number): IssueId =>
  decodeIssueId(`019845e1-682f-4b02-a706-${index.toString(16).padStart(12, "0")}`)

const eventId = (index: number): EventId => decodeEventId(index.toString(16).padStart(32, "0"))

const claimOnce = Effect.fnUntraced(function* (leaseSeconds?: number) {
  const outbox = yield* NotificationOutbox
  const [first] = yield* outbox.claim(leaseSeconds ?? 60, 1)
  return Option.fromUndefinedOr(first)
})

const recordHit = (
  rule: AlertRule,
  options: {
    readonly issueId: IssueId
    readonly eventId: EventId
    readonly firedAt: number
    readonly observed?: number
    readonly ruleName?: string
    readonly environment?: string
  },
) =>
  Effect.flatMap(AlertStore, (store) =>
    inTx(
      store.record({
        ruleId: rule.id,
        ruleName: options.ruleName ?? rule.name,
        actions: rule.actions,
        projectId: rule.projectId,
        issueId: options.issueId,
        eventId: options.eventId,
        environment: Option.fromUndefinedOr(options.environment),
        condition: rule.condition,
        observed: options.observed ?? 1,
        firedAt: options.firedAt,
      }),
    ),
  )

withTestPostgresLayer("AlertStore 与 NotificationOutbox 存储不变量", alertsLayer, (test) => {
  describe("AlertStore 规则启停、整条替换与命中记账", () => {
    test.effect(
      "rules 只返回启用规则、allRules 返回全量，updateRule 整条替换且跨项目修改/删除不得越权",
      () =>
        Effect.gen(function* () {
          const store = yield* AlertStore
          const db = yield* Db
          const p1 = projectId("101")
          const p2 = projectId("102")

          const active = yield* store.createRule({
            projectId: p1,
            name: "初始新问题规则",
            environment: Option.none(),
            condition: { type: "new_issue" },
            throttleSeconds: 300,
            enabled: true,
            actions: [{ type: "webhook", url: "https://hook.example.invalid/a" }],
          })
          const disabled = yield* store.createRule({
            projectId: p1,
            name: "停用规则",
            environment: Option.none(),
            condition: { type: "regression" },
            throttleSeconds: 60,
            enabled: false,
            actions: [],
          })
          const otherProjectRule = yield* store.createRule({
            projectId: p2,
            name: "他项目规则",
            environment: Option.none(),
            condition: { type: "new_issue" },
            throttleSeconds: 120,
            enabled: true,
            actions: [],
          })

          const enabledOnly = yield* store.rules(p1)
          const all = yield* store.allRules(p1)
          assert.deepStrictEqual(
            enabledOnly.map((rule) => rule.id),
            [active.id],
          )
          assert.strictEqual(all.length, 2)
          assert.isTrue(all.some((rule) => rule.id === disabled.id && !rule.enabled))

          const crossUpdate = yield* store.updateRule(p2, active.id, {
            name: "越权改名",
            environment: Option.none(),
            condition: { type: "regression" },
            throttleSeconds: 0,
            enabled: false,
            actions: [],
          })
          assert.isTrue(Option.isNone(crossUpdate), "跨项目 updateRule 必须返回 None")
          assert.isTrue(
            Option.isNone(yield* inTx(store.deleteRule(p2, active.id))),
            "跨项目 deleteRule 必须返回 None",
          )

          const replaced = expectSome(
            yield* store.updateRule(p1, active.id, {
              name: "替换后的频次规则",
              environment: Option.some("production"),
              condition: { type: "event_frequency", threshold: 5, window_seconds: 120 },
              throttleSeconds: 90,
              enabled: false,
              actions: [
                { type: "webhook", url: "https://hook.example.invalid/b1" },
                { type: "webhook", url: "https://hook.example.invalid/b2" },
              ],
            }),
          )
          assert.strictEqual(replaced.name, "替换后的频次规则")
          assert.deepStrictEqual(replaced.environment, Option.some("production"))
          assert.deepStrictEqual(replaced.condition, {
            type: "event_frequency",
            threshold: 5,
            window_seconds: 120,
          })
          assert.strictEqual(replaced.throttleSeconds, 90)
          assert.isFalse(replaced.enabled)
          assert.strictEqual(replaced.actions.length, 2)
          assert.strictEqual((yield* store.rules(p1)).length, 0, "规则停用后 rules() 不再返回")

          yield* recordHit(otherProjectRule, {
            issueId: issueId(1),
            eventId: eventId(1),
            firedAt: 1_700_000_100,
          })
          assert.isTrue(Option.isSome(yield* store.lastFiredAt(otherProjectRule.id, issueId(1))))
          assert.deepStrictEqual(
            expectSome(yield* inTx(store.deleteRule(p2, otherProjectRule.id))),
            otherProjectRule,
          )

          const lingeringStates = yield* db
            .select()
            .from(alertRuleStates)
            .where(eq(alertRuleStates.ruleId, otherProjectRule.id))
            .pipe(Effect.orDie)
          assert.strictEqual(lingeringStates.length, 0, "删除规则应级联清理 alert_rule_states")
        }),
    )

    test.effect(
      "record 同事务写入命中、多 action 展开、按 (rule_id, event_id) 幂等去重且按项目隔离统计",
      () =>
        Effect.gen(function* () {
          const store = yield* AlertStore
          const outbox = yield* NotificationOutbox
          const db = yield* Db
          const p1 = projectId("101")
          const p2 = projectId("102")
          const i1 = issueId(10)
          const e1 = eventId(10)
          const e2 = eventId(11)

          const multiActionRule = yield* store.createRule({
            projectId: p1,
            name: "双目标告警",
            environment: Option.none(),
            condition: { type: "event_frequency", threshold: 2, window_seconds: 60 },
            throttleSeconds: 300,
            enabled: true,
            actions: [
              { type: "webhook", url: "https://hook.example.invalid/one" },
              { type: "webhook", url: "https://hook.example.invalid/two" },
            ],
          })
          const noActionRule = yield* store.createRule({
            projectId: p1,
            name: "无动作规则",
            environment: Option.none(),
            condition: { type: "new_issue" },
            throttleSeconds: 0,
            enabled: true,
            actions: [],
          })
          const otherRule = yield* store.createRule({
            projectId: p2,
            name: "另一项目规则",
            environment: Option.none(),
            condition: { type: "new_issue" },
            throttleSeconds: 0,
            enabled: true,
            actions: [{ type: "webhook", url: "https://hook.example.invalid/other" }],
          })

          yield* recordHit(multiActionRule, {
            issueId: i1,
            eventId: e1,
            observed: 3,
            firedAt: 1_700_001_000,
          })
          yield* recordHit(multiActionRule, {
            ruleName: "重复求值不应覆盖",
            issueId: i1,
            eventId: e1,
            observed: 99,
            firedAt: 1_700_009_999,
          })
          yield* recordHit(noActionRule, { issueId: i1, eventId: e2, firedAt: 1_700_002_000 })
          yield* recordHit(otherRule, {
            issueId: issueId(20),
            eventId: eventId(20),
            firedAt: 1_700_003_000,
          })

          const hitRows = yield* db
            .select()
            .from(alertHits)
            .where(eq(alertHits.ruleId, multiActionRule.id))
            .pipe(Effect.orDie)
          assert.strictEqual(
            hitRows.length,
            1,
            "同 (rule_id, event_id) 重复 record 不得写入第二条命中",
          )
          assert.strictEqual(hitRows[0]?.observed, 3, "重复 record 不得覆盖首次 observed")
          assert.deepStrictEqual(
            yield* store.lastFiredAt(multiActionRule.id, i1),
            Option.some(1_700_001_000),
            "重复 record 不得覆盖节流时间戳",
          )

          const p1Deliveries = yield* outbox.deliveries(p1, { state: Option.none(), limit: 10 })
          assert.strictEqual(
            p1Deliveries.length,
            2,
            "两个 action 应展开为两条 outbox，空动作规则不入队",
          )

          const projectStats = yield* store.stats(p1)
          assert.strictEqual(projectStats.size, 2, "stats 只统计当前项目规则")
          assert.strictEqual(projectStats.get(multiActionRule.id)?.hits, 1)
          assert.strictEqual(projectStats.get(noActionRule.id)?.hits, 1)

          const recent = yield* store.recentHits(p1, 1)
          assert.strictEqual(recent.length, 1)
          assert.strictEqual(
            recent[0]?.ruleId,
            noActionRule.id,
            "recentHits 应按 firedAt 倒序并遵守 limit",
          )
        }),
    )

    test.effect("通知载荷与目标地址在入队时定型，修改规则不影响已入队记录", () =>
      Effect.gen(function* () {
        const store = yield* AlertStore
        const p1 = projectId("101")

        const rule = yield* store.createRule({
          projectId: p1,
          name: "双目标告警",
          environment: Option.none(),
          condition: { type: "event_frequency", threshold: 2, window_seconds: 60 },
          throttleSeconds: 300,
          enabled: true,
          actions: [
            { type: "webhook", url: "https://hook.example.invalid/one" },
            { type: "webhook", url: "https://hook.example.invalid/two" },
          ],
        })

        yield* recordHit(rule, {
          issueId: issueId(10),
          eventId: eventId(10),
          observed: 3,
          firedAt: 1_700_001_000,
        })

        yield* store.updateRule(p1, rule.id, {
          name: "已改名的新规则",
          environment: Option.none(),
          condition: rule.condition,
          throttleSeconds: 600,
          enabled: true,
          actions: [{ type: "webhook", url: "https://hook.example.invalid/changed" }],
        })

        const claimed = [expectSome(yield* claimOnce(60)), expectSome(yield* claimOnce(60))]
        assert.isTrue(Option.isNone(yield* claimOnce(60)))
        for (const delivery of claimed) {
          assert.strictEqual(
            delivery.payload.rule.name,
            "双目标告警",
            "修改规则后已入队通知体不得重新渲染",
          )
          assert.strictEqual(delivery.target.type, "webhook")
          if (delivery.target.type === "webhook") {
            assert.notStrictEqual(
              delivery.target.url,
              "https://hook.example.invalid/changed",
              "修改规则后已入队目标地址保持快照不变",
            )
          }
        }
      }),
    )
  })

  describe("NotificationOutbox 并发租约、令牌隔离、退避与手动重试", () => {
    test.effect("6 个并发消费者抢占 5 条通知不重复领取，多余消费者返回 None", () =>
      Effect.gen(function* () {
        const store = yield* AlertStore
        const p1 = projectId("201")
        const rule = yield* store.createRule({
          projectId: p1,
          name: "并发抢占规则",
          environment: Option.none(),
          condition: { type: "new_issue" },
          throttleSeconds: 0,
          enabled: true,
          actions: [{ type: "webhook", url: "https://hook.example.invalid/concurrent" }],
        })

        for (const index of [1, 2, 3, 4, 5]) {
          yield* recordHit(rule, {
            issueId: issueId(index),
            eventId: eventId(100 + index),
            firedAt: 1_700_010_000 + index,
          })
        }

        const claimed = yield* Effect.forEach([0, 1, 2, 3, 4, 5], () => claimOnce(), {
          concurrency: 6,
        })
        const deliveries = Arr.getSomes(claimed)

        assert.strictEqual(deliveries.length, 5)
        assert.strictEqual(claimed.filter(Option.isNone).length, 1)
        assert.strictEqual(new Set(deliveries.map((item) => item.id)).size, 5)
        assert.strictEqual(new Set(deliveries.map((item) => item.token)).size, 5)
      }),
    )

    test.effect(
      "租约过期后旧令牌无法 complete 或破坏新接管租约，新令牌可正常完成并记 deliveredAt",
      () =>
        Effect.gen(function* () {
          const store = yield* AlertStore
          const outbox = yield* NotificationOutbox
          const db = yield* Db
          const p1 = projectId("202")
          const rule = yield* store.createRule({
            projectId: p1,
            name: "租约接管规则",
            environment: Option.none(),
            condition: { type: "new_issue" },
            throttleSeconds: 0,
            enabled: true,
            actions: [{ type: "webhook", url: "https://hook.example.invalid/lease" }],
          })

          yield* recordHit(rule, {
            issueId: issueId(30),
            eventId: eventId(200),
            firedAt: 1_700_020_000,
          })

          const stale = expectSome(yield* claimOnce(30), "首次领取投递失败")
          assert.strictEqual(stale.attempts, 1)

          yield* db
            .update(notificationOutbox)
            .set({ leaseUntil: sql`now() - interval '1 second'` })
            .where(eq(notificationOutbox.id, stale.id))
            .pipe(Effect.orDie)

          assert.isFalse(
            yield* inTx(outbox.complete(stale)),
            "租约已过期时旧令牌 complete 必须返回 false",
          )

          const fresh = expectSome(yield* claimOnce(30), "租约过期后新消费者应能接管")
          assert.strictEqual(fresh.id, stale.id)
          assert.strictEqual(fresh.attempts, 2)
          assert.notStrictEqual(fresh.token, stale.token)

          assert.isFalse(yield* inTx(outbox.complete(stale)))
          assert.isFalse(
            yield* outbox.fail(stale, {
              reason: "http_500",
              retryAfter: Option.none(),
            }),
          )

          const [stillProcessing] = yield* db
            .select()
            .from(notificationOutbox)
            .where(eq(notificationOutbox.id, fresh.id))
            .pipe(Effect.orDie)
          assert.strictEqual(stillProcessing?.state, "processing")
          assert.strictEqual(stillProcessing?.leaseToken, fresh.token)
          assert.isNull(stillProcessing?.lastError)

          assert.isTrue(yield* inTx(outbox.complete(fresh)))

          const [delivered] = yield* db
            .select()
            .from(notificationOutbox)
            .where(eq(notificationOutbox.id, fresh.id))
            .pipe(Effect.orDie)
          assert.isDefined(delivered)
          assert.strictEqual(delivered.state, "delivered")
          assert.isNull(delivered.leaseToken)
          assert.isNull(delivered.leaseUntil)
          assert.isNotNull(delivered.deliveredAt)
        }),
    )

    test.effect(
      "退避期内不可重复领取，终态 failed 才允许手动 retry 且归零 attempts，其他状态及跨项目 retry 一律拒绝",
      () =>
        Effect.gen(function* () {
          const store = yield* AlertStore
          const outbox = yield* NotificationOutbox
          const db = yield* Db
          const p1 = projectId("203")
          const p2 = projectId("204")
          const rule = yield* store.createRule({
            projectId: p1,
            name: "重试规则",
            environment: Option.none(),
            condition: { type: "new_issue" },
            throttleSeconds: 0,
            enabled: true,
            actions: [{ type: "webhook", url: "https://hook.example.invalid/retry" }],
          })

          yield* recordHit(rule, {
            issueId: issueId(40),
            eventId: eventId(300),
            firedAt: 1_700_030_000,
          })

          const pendingList = yield* outbox.deliveries(p1, {
            state: Option.some("pending"),
            limit: 10,
          })
          assert.strictEqual(pendingList.length, 1)
          const pending = pendingList[0]
          assert.isDefined(pending)
          const deliveryId = pending.id

          assert.isTrue(
            Option.isNone(yield* outbox.retry(p1, deliveryId)),
            "pending 状态不允许手动 retry",
          )

          const first = expectSome(yield* claimOnce(30), "领取失败")
          assert.isTrue(
            Option.isNone(yield* outbox.retry(p1, deliveryId)),
            "processing 状态不允许手动 retry",
          )

          assert.isTrue(
            yield* outbox.fail(first, {
              reason: "http_503",
              retryAfter: Option.some(120),
            }),
          )
          assert.isTrue(Option.isNone(yield* claimOnce(30)), "退避期未到前不得被再次领取")

          yield* db
            .update(notificationOutbox)
            .set({ availableAt: sql`now() - interval '1 second'` })
            .where(eq(notificationOutbox.id, deliveryId))
            .pipe(Effect.orDie)

          const second = expectSome(yield* claimOnce(30), "退避到期后应能再次领取")
          assert.strictEqual(second.attempts, 2)

          assert.isTrue(
            yield* outbox.fail(second, {
              reason: "http_400",
              retryAfter: Option.none(),
            }),
          )
          assert.isTrue(Option.isNone(yield* claimOnce(30)), "failed 终态不得被自动领取")
          assert.isTrue(
            Option.isNone(yield* outbox.retry(p2, deliveryId)),
            "跨项目手动 retry 必须返回 None",
          )

          const retried = expectSome(
            yield* outbox.retry(p1, deliveryId),
            "同项目 failed 状态手动 retry 必须成功",
          )
          assert.strictEqual(retried.state, "pending")
          assert.strictEqual(retried.attempts, 0, "手动 retry 必须把 attempts 归零")
          assert.isTrue(Option.isNone(retried.lastError))

          const third = expectSome(yield* claimOnce(30), "手动 retry 后应立即可被领取")
          assert.strictEqual(third.attempts, 1, "归零后重新领取 attempts 应从 1 起算")

          assert.isTrue(yield* inTx(outbox.complete(third)))
          assert.isTrue(
            Option.isNone(yield* outbox.retry(p1, deliveryId)),
            "delivered 状态不允许手动 retry",
          )

          const deliveredOnly = yield* outbox.deliveries(p1, {
            state: Option.some("delivered"),
            limit: 10,
          })
          const failedOnly = yield* outbox.deliveries(p1, {
            state: Option.some("failed"),
            limit: 10,
          })
          assert.strictEqual(deliveredOnly.length, 1)
          assert.strictEqual(failedOnly.length, 0)
        }),
    )
  })
})
