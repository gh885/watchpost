import { assert, describe } from "@effect/vitest"
import {
  AlertStore,
  NotificationOutbox,
  alertRules,
  notificationOutbox,
} from "@watchpost/alerts/db"
import type { EventId } from "@watchpost/events"
import { IssueActionSchema, type IssueAction } from "@watchpost/issues"
import { ActionLog, issueActionLog } from "@watchpost/issues/db"
import { Db, toDate } from "@watchpost/postgres"
import { expectDefined, nowSeconds, waitUntil } from "@watchpost/testing/effect"
import { eventId, issueId, projectId } from "@watchpost/testing/ids"
import { inTx, withTestPostgresLayer } from "@watchpost/testing/postgres"
import type { IssueId, ProjectId } from "@watchpost/wire"
import { eq, sql } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"
import { HttpClient, HttpClientError, HttpClientResponse } from "effect/http"

import { alertConsumer } from "../src/alerts/alert-consumer.ts"
import { deliveryConsumer } from "../src/alerts/delivery-consumer.ts"
import { smtpEmailSenderLayer } from "../src/alerts/email-sender.ts"
import { workerTestLayer } from "./worker-fixtures.ts"

const encodeAction = Schema.encodeEffect(IssueActionSchema)

const insertAction = Effect.fnUntraced(function* (input: {
  readonly projectId: ProjectId
  readonly occurredAtSec: number
  readonly action:
    | Omit<Extract<IssueAction, { type: "issue_created" | "event_counted" }>, "environment">
    | Omit<Extract<IssueAction, { type: "issue_regressed" }>, "environment">
}) {
  const db = yield* Db
  const { type, ...data } = yield* encodeAction({
    ...input.action,
    environment: Option.none(),
  }).pipe(Effect.orDie)
  const [row] = yield* db
    .insert(issueActionLog)
    .values({
      projectId: input.projectId,
      issueId: input.action.issueId,
      type,
      source: "ingest",
      data,
      occurredAt: toDate(input.occurredAtSec),
    })
    .returning({ id: issueActionLog.id })
    .pipe(Effect.orDie)
  return expectDefined(row, "插入操作日志失败").id
})

const makeMockHttpClient = (responses: readonly (number | "transport_error")[]) => {
  let count = 0
  const client = HttpClient.make((request) => {
    const next = responses[count] ?? 200
    count += 1
    if (next === "transport_error") {
      return Effect.fail(
        new HttpClientError.HttpClientError({
          reason: new HttpClientError.TransportError({
            request,
            cause: new Error("连接被对端重置"),
          }),
        }),
      )
    }
    return Effect.succeed(HttpClientResponse.fromWeb(request, new Response(null, { status: next })))
  })
  return { client, callCount: () => count }
}

const seedDeliveryRuleAndHit = Effect.fnUntraced(function* (options: {
  readonly projectId: ProjectId
  readonly name: string
  readonly url: string
  readonly issueId: IssueId
  readonly eventId: EventId
  readonly firedAt: number
}) {
  const store = yield* AlertStore
  const rule = yield* store.createRule({
    projectId: options.projectId,
    name: options.name,
    environment: Option.none(),
    condition: { type: "new_issue" },
    throttleSeconds: 0,
    enabled: true,
    actions: [{ type: "webhook", url: options.url }],
  })
  yield* inTx(
    store.record({
      ruleId: rule.id,
      ruleName: rule.name,
      actions: rule.actions,
      projectId: options.projectId,
      issueId: options.issueId,
      eventId: options.eventId,
      environment: Option.none(),
      condition: rule.condition,
      observed: 1,
      firedAt: options.firedAt,
    }),
  )
  return rule
})

const backdateOutbox = Effect.flatMap(Db, (db) =>
  db
    .update(notificationOutbox)
    .set({ availableAt: sql`now() - interval '1 second'` })
    .pipe(Effect.orDie),
)

const waitDeliveryByState = (
  pid: ProjectId,
  state: "pending" | "failed",
  predicate?: (row: { readonly attempts: number }) => boolean,
) =>
  Effect.flatMap(NotificationOutbox, (outbox) =>
    waitUntil(
      `通知进入 ${state}`,
      Effect.map(outbox.deliveries(pid, { state: Option.some(state), limit: 5 }), (rows) => {
        const match = rows.find((row) => (predicate === undefined ? true : predicate(row)))
        return Option.fromUndefinedOr(match)
      }),
    ),
  )

withTestPostgresLayer(
  "Worker alertConsumer 与 deliveryConsumer 集成不变量",
  workerTestLayer,
  (test) => {
    describe("alertConsumer 规则时间边界、滑动窗口阈值与节流", () => {
      test.effect(
        "规则不补发 created_at 之前的历史事实，event_frequency 严格大于阈值且受滑动窗口与节流约束",
        () =>
          Effect.gen(function* () {
            const store = yield* AlertStore
            const outbox = yield* NotificationOutbox
            const log = yield* ActionLog
            const db = yield* Db

            const p1 = projectId("301")
            const i1 = issueId(1)
            const nowSec = yield* nowSeconds

            const freqRule = yield* store.createRule({
              projectId: p1,
              name: "频次阈值规则",
              environment: Option.none(),
              condition: { type: "event_frequency", threshold: 2, window_seconds: 60 },
              throttleSeconds: 300,
              enabled: true,
              actions: [{ type: "webhook", url: "https://hook.example.invalid/freq" }],
            })
            const disabledRule = yield* store.createRule({
              projectId: p1,
              name: "停用的新问题规则",
              environment: Option.none(),
              condition: { type: "new_issue" },
              throttleSeconds: 0,
              enabled: false,
              actions: [{ type: "webhook", url: "https://hook.example.invalid/disabled" }],
            })
            const regressionRule = yield* store.createRule({
              projectId: p1,
              name: "回归规则",
              environment: Option.none(),
              condition: { type: "regression" },
              throttleSeconds: 0,
              enabled: true,
              actions: [{ type: "webhook", url: "https://hook.example.invalid/regression" }],
            })

            const ruleCreatedAtSec = nowSec - 30
            yield* db
              .update(alertRules)
              .set({ createdAt: toDate(ruleCreatedAtSec) })
              .pipe(Effect.orDie)

            yield* insertAction({
              projectId: p1,
              occurredAtSec: nowSec - 40,
              action: {
                type: "issue_regressed",
                issueId: i1,
                eventId: eventId(1),
                timestamp: nowSec - 40,
                resolvedAt: nowSec - 60,
              },
            })
            yield* insertAction({
              projectId: p1,
              occurredAtSec: nowSec - 120,
              action: {
                type: "event_counted",
                issueId: i1,
                eventId: eventId(2),
                timestamp: nowSec - 120,
              },
            })
            yield* insertAction({
              projectId: p1,
              occurredAtSec: nowSec - 20,
              action: {
                type: "issue_created",
                issueId: i1,
                eventId: eventId(3),
                timestamp: nowSec - 20,
              },
            })
            for (const [seq, offset] of [
              [3, 20],
              [4, 18],
              [5, 16],
              [6, 14],
            ] as const) {
              yield* insertAction({
                projectId: p1,
                occurredAtSec: nowSec - offset,
                action: {
                  type: "event_counted",
                  issueId: i1,
                  eventId: eventId(seq),
                  timestamp: nowSec - offset,
                },
              })
            }
            const lastActionId = yield* insertAction({
              projectId: p1,
              occurredAtSec: nowSec - 12,
              action: {
                type: "issue_regressed",
                issueId: i1,
                eventId: eventId(7),
                timestamp: nowSec - 12,
                resolvedAt: nowSec - 25,
              },
            })

            yield* Effect.scoped(
              Effect.gen(function* () {
                yield* Effect.forkScoped(Layer.launch(alertConsumer({ pollMilliseconds: 20 })))
                yield* waitUntil(
                  "alertConsumer 推进游标至最后一条写入事实",
                  Effect.map(log.cursor("alerts"), (cursor) =>
                    Option.filter(cursor, (position) => position.id >= lastActionId),
                  ),
                )
              }),
            )

            const hits = yield* store.recentHits(p1, 20)
            const freqHits = hits.filter((hit) => hit.ruleId === freqRule.id)
            const regHits = hits.filter((hit) => hit.ruleId === regressionRule.id)
            const disabledHits = hits.filter((hit) => hit.ruleId === disabledRule.id)

            assert.strictEqual(disabledHits.length, 0, "停用规则不得命中")
            assert.strictEqual(
              regHits.length,
              1,
              "创建规则之前的历史 issue_regressed 不得补发，仅创建后的那条命中",
            )
            assert.strictEqual(regHits[0]?.eventId, eventId(7))
            assert.strictEqual(
              freqHits.length,
              1,
              "窗口内 4 条事件满足 >2 后因节流期 300s 仅应触发 1 次",
            )
            assert.strictEqual(freqHits[0]?.eventId, eventId(5))
            assert.strictEqual(
              freqHits[0]?.observed,
              3,
              "首次超过阈值时只计当时窗口内的 3 条，不含过期事件和后续事件",
            )
            assert.strictEqual(
              (yield* outbox.deliveries(p1, { state: Option.none(), limit: 20 })).length,
              2,
            )
          }),
      )
    })

    describe("deliveryConsumer 传输异常、429/5xx 重试与超预算耗尽", () => {
      test.effect(
        "传输异常与 429 退避重试，达 maxAttempts 遇 503 转终态 failed 并保留最后错误码",
        () =>
          Effect.gen(function* () {
            const p1 = projectId("402")
            yield* seedDeliveryRuleAndHit({
              projectId: p1,
              name: "重试耗尽规则",
              url: "https://hook.example.invalid/retry",
              issueId: issueId(51),
              eventId: eventId(402),
              firedAt: 1_700_040_100,
            })

            const mock = makeMockHttpClient(["transport_error", 429, 503])
            const runner = deliveryConsumer({ pollMilliseconds: 20, maxAttempts: 3 }).pipe(
              Layer.provide([
                Layer.succeed(HttpClient.HttpClient, mock.client),
                smtpEmailSenderLayer({ smtp: Option.none(), consoleUrl: "" }),
              ]),
            )

            yield* Effect.scoped(
              Effect.gen(function* () {
                yield* Effect.forkScoped(Layer.launch(runner))

                const afterTransport = yield* waitDeliveryByState(
                  p1,
                  "pending",
                  (row) => row.attempts === 1,
                )
                assert.deepStrictEqual(afterTransport.lastError, Option.some("transport_failure"))

                yield* backdateOutbox

                const after429 = yield* waitDeliveryByState(
                  p1,
                  "pending",
                  (row) => row.attempts === 2,
                )
                assert.deepStrictEqual(after429.lastError, Option.some("http_429"))

                yield* backdateOutbox

                const exhausted = yield* waitDeliveryByState(p1, "failed")
                assert.strictEqual(exhausted.attempts, 3)
                assert.deepStrictEqual(exhausted.lastError, Option.some("http_503"))
                assert.strictEqual(mock.callCount(), 3)
              }),
            )
          }),
      )

      test.effect(
        "领取时 attempts 已超过 maxAttempts 直接 exhaust，不发起外部请求且保留原 last_error",
        () =>
          Effect.gen(function* () {
            const db = yield* Db
            const p1 = projectId("404")
            const rule = yield* seedDeliveryRuleAndHit({
              projectId: p1,
              name: "超预算耗尽规则",
              url: "https://hook.example.invalid/exhaust",
              issueId: issueId(53),
              eventId: eventId(404),
              firedAt: 1_700_040_300,
            })

            yield* db
              .update(notificationOutbox)
              .set({
                attempts: 2,
                lastError: "http_503",
                state: "pending",
                availableAt: sql`now() - interval '1 second'`,
              })
              .where(eq(notificationOutbox.ruleId, rule.id))
              .pipe(Effect.orDie)

            const mock = makeMockHttpClient([200])
            const runner = deliveryConsumer({ pollMilliseconds: 20, maxAttempts: 2 }).pipe(
              Layer.provide([
                Layer.succeed(HttpClient.HttpClient, mock.client),
                smtpEmailSenderLayer({ smtp: Option.none(), consoleUrl: "" }),
              ]),
            )

            yield* Effect.scoped(
              Effect.gen(function* () {
                yield* Effect.forkScoped(Layer.launch(runner))
                const exhausted = yield* waitDeliveryByState(p1, "failed")
                assert.strictEqual(exhausted.attempts, 3)
                assert.deepStrictEqual(exhausted.lastError, Option.some("http_503"))
                assert.strictEqual(mock.callCount(), 0, "超预算耗尽时不得再发起 Webhook HTTP 请求")
              }),
            )
          }),
      )
    })
  },
)
