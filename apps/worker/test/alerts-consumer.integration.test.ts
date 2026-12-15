import { assert } from "@effect/vitest"
import { alertStoreLayer, notificationOutboxLayer } from "@watchpost/alerts/db"
import { AlertStore, NotificationOutbox } from "@watchpost/alerts/service"
import { EventIdSchema, type EventId } from "@watchpost/events/interfaces"
import { IssueIdSchema, type IssueId } from "@watchpost/issues"
import { actionLogLayer } from "@watchpost/issues/db"
import { ActionLog } from "@watchpost/issues/service"
import { Db, toDate } from "@watchpost/postgres"
import { ProjectIdSchema, type ProjectId } from "@watchpost/projects"
import { withTestPostgresLayer } from "@watchpost/testing/postgres"
import { sql } from "drizzle-orm"
import { Clock, DateTime, Duration, Effect, Fiber, Layer, Option, References, Schema } from "effect"
import { HttpClient, HttpClientError, HttpClientResponse } from "effect/http"

import { alertConsumer } from "../src/alert_consumer.ts"
import { deliveryConsumer } from "../src/delivery_consumer.ts"

const storageLayer = Layer.mergeAll(
  alertStoreLayer,
  notificationOutboxLayer,
  actionLogLayer,
  Layer.succeed(References.MinimumLogLevel, "Error"),
)

const projectId = (value: string): ProjectId =>
  Option.getOrThrow(Schema.decodeOption(ProjectIdSchema)(value))

const issueId = (index: number): IssueId =>
  Option.getOrThrow(
    Schema.decodeOption(IssueIdSchema)(
      `019845e1-682f-4b02-a706-${index.toString(16).padStart(12, "0")}`,
    ),
  )

const eventId = (index: number): EventId =>
  Option.getOrThrow(Schema.decodeOption(EventIdSchema)(index.toString(16).padStart(32, "0")))

const encodeActionData = Schema.encodeEffect(
  Schema.fromJsonString(
    Schema.Struct({
      issueId: Schema.String,
      eventId: Schema.String,
      timestamp: Schema.Finite,
      resolvedAt: Schema.optionalKey(Schema.Finite),
    }),
  ),
)

const waitUntil = Effect.fnUntraced(function* <A, E, R>(
  label: string,
  check: Effect.Effect<Option.Option<A>, E, R>,
  timeoutMs = 5_000,
) {
  const deadline = (yield* Clock.currentTimeMillis) + timeoutMs
  while ((yield* Clock.currentTimeMillis) < deadline) {
    const result = yield* check
    if (Option.isSome(result)) return result.value
    yield* Effect.sleep(Duration.millis(25))
  }
  return assert.fail(`等待超时（${timeoutMs}ms）：${label}`)
})

const insertAction = Effect.fnUntraced(function* (input: {
  readonly projectId: ProjectId
  readonly occurredAtSec: number
  readonly action:
    | {
        readonly type: "issue_created" | "event_counted"
        readonly issueId: IssueId
        readonly eventId: EventId
        readonly timestamp: number
      }
    | {
        readonly type: "issue_regressed"
        readonly issueId: IssueId
        readonly eventId: EventId
        readonly timestamp: number
        readonly resolvedAt: number
      }
}) {
  const db = yield* Db
  const payload = yield* encodeActionData(
    input.action.type === "issue_regressed"
      ? {
          issueId: input.action.issueId,
          eventId: input.action.eventId,
          timestamp: input.action.timestamp,
          resolvedAt: input.action.resolvedAt,
        }
      : {
          issueId: input.action.issueId,
          eventId: input.action.eventId,
          timestamp: input.action.timestamp,
        },
  ).pipe(Effect.orDie)
  yield* db
    .execute(
      sql`INSERT INTO issue_action_log (project_id, issue_id, type, source, data, occurred_at)
          VALUES (${input.projectId}, ${input.action.issueId}, ${input.action.type}, 'ingest', ${payload}::jsonb, ${toDate(input.occurredAtSec)})`,
    )
    .pipe(Effect.orDie)
})

withTestPostgresLayer(
  "Worker alertConsumer 规则创建时间边界、滑动窗口阈值与节流不变量",
  storageLayer,
  (test) => {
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
          const nowMs = DateTime.toEpochMillis(yield* DateTime.now)
          const nowSec = nowMs / 1000

          const freqRule = yield* store.createRule({
            projectId: p1,
            name: "频次阈值规则",
            condition: { type: "event_frequency", threshold: 2, window_seconds: 60 },
            throttleSeconds: 300,
            enabled: true,
            actions: [{ type: "webhook", url: "https://hook.example.invalid/freq" }],
          })
          const disabledRule = yield* store.createRule({
            projectId: p1,
            name: "停用的新问题规则",
            condition: { type: "new_issue" },
            throttleSeconds: 0,
            enabled: true,
            actions: [{ type: "webhook", url: "https://hook.example.invalid/disabled" }],
          })
          const regressionRule = yield* store.createRule({
            projectId: p1,
            name: "回归规则",
            condition: { type: "regression" },
            throttleSeconds: 0,
            enabled: true,
            actions: [{ type: "webhook", url: "https://hook.example.invalid/regression" }],
          })

          yield* store.updateRule(p1, disabledRule.id, {
            name: disabledRule.name,
            condition: disabledRule.condition,
            throttleSeconds: 0,
            enabled: false,
            actions: disabledRule.actions,
          })

          const ruleCreatedAtSec = nowSec - 30
          yield* db
            .execute(sql`UPDATE alert_rules SET created_at = ${toDate(ruleCreatedAtSec)}`)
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
          yield* insertAction({
            projectId: p1,
            occurredAtSec: nowSec - 20,
            action: {
              type: "event_counted",
              issueId: i1,
              eventId: eventId(3),
              timestamp: nowSec - 20,
            },
          })
          yield* insertAction({
            projectId: p1,
            occurredAtSec: nowSec - 18,
            action: {
              type: "event_counted",
              issueId: i1,
              eventId: eventId(4),
              timestamp: nowSec - 18,
            },
          })
          yield* insertAction({
            projectId: p1,
            occurredAtSec: nowSec - 16,
            action: {
              type: "event_counted",
              issueId: i1,
              eventId: eventId(5),
              timestamp: nowSec - 16,
            },
          })
          yield* insertAction({
            projectId: p1,
            occurredAtSec: nowSec - 14,
            action: {
              type: "event_counted",
              issueId: i1,
              eventId: eventId(6),
              timestamp: nowSec - 14,
            },
          })
          yield* insertAction({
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

          const fiber = yield* Effect.forkChild(
            Layer.launch(alertConsumer({ pollMilliseconds: 20 })),
          )
          try {
            yield* waitUntil(
              "alertConsumer 推进游标并处理全部事实",
              Effect.gen(function* () {
                const cursor = yield* log.cursor("alerts")
                if (Option.isNone(cursor)) return Option.none()
                const hits = yield* store.recentHits(p1, 20)
                return hits.length >= 2 ? Option.some(hits) : Option.none()
              }),
            )
            yield* Effect.sleep(Duration.millis(120))
          } finally {
            yield* Fiber.interrupt(fiber)
          }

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
          assert.strictEqual(
            freqHits[0]?.observed,
            4,
            "滑动窗口应忽略 120s 外的旧事件，只计窗口内 4 条",
          )

          const deliveries = yield* outbox.deliveries(p1, { state: Option.none(), limit: 20 })
          assert.strictEqual(deliveries.length, 2)
        }),
    )
  },
)

const makeMockHttpClient = (
  responses: readonly (number | "transport_error")[],
  calls: { count: number },
) =>
  HttpClient.make((request) => {
    const next = responses[calls.count] ?? 200
    calls.count += 1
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

withTestPostgresLayer(
  "Worker deliveryConsumer 状态码终态、退避上限与传输失败耗尽不变量",
  storageLayer,
  (test) => {
    test.effect("非 429 的 4xx（400/404）直接终态 failed，不消耗重试预算", () =>
      Effect.gen(function* () {
        const store = yield* AlertStore
        const outbox = yield* NotificationOutbox
        const p1 = projectId("401")
        const rule = yield* store.createRule({
          projectId: p1,
          name: "4xx 终态规则",
          condition: { type: "new_issue" },
          throttleSeconds: 0,
          enabled: true,
          actions: [{ type: "webhook", url: "https://hook.example.invalid/404" }],
        })

        yield* store.record({
          ruleId: rule.id,
          ruleName: rule.name,
          actions: rule.actions,
          projectId: p1,
          issueId: issueId(50),
          eventId: eventId(401),
          condition: rule.condition,
          observed: 1,
          firedAt: 1_700_040_000,
        })

        const calls = { count: 0 }
        const fiber = yield* Effect.forkChild(
          Layer.launch(deliveryConsumer({ pollMilliseconds: 20, maxAttempts: 4 })).pipe(
            Effect.provideService(HttpClient.HttpClient, makeMockHttpClient([404, 200], calls)),
          ),
        )
        try {
          const failed = yield* waitUntil(
            "404 通知进入 failed 终态",
            Effect.gen(function* () {
              const rows = yield* outbox.deliveries(p1, { state: Option.some("failed"), limit: 5 })
              return rows[0] !== undefined ? Option.some(rows[0]) : Option.none()
            }),
          )
          yield* Effect.sleep(Duration.millis(100))
          assert.strictEqual(failed.attempts, 1)
          assert.isTrue(Option.isSome(failed.lastError))
          if (Option.isSome(failed.lastError)) {
            assert.strictEqual(failed.lastError.value, "http_404")
          }
          assert.strictEqual(calls.count, 1, "非 429 的 4xx 不得触发第二次投递请求")
        } finally {
          yield* Fiber.interrupt(fiber)
        }
      }),
    )

    test.effect(
      "429 与 5xx 按 2^attempts 退避重试，达 maxAttempts 后转 failed 并保留最后一次状态码",
      () =>
        Effect.gen(function* () {
          const store = yield* AlertStore
          const outbox = yield* NotificationOutbox
          const db = yield* Db
          const p1 = projectId("402")
          const rule = yield* store.createRule({
            projectId: p1,
            name: "5xx 重试耗尽规则",
            condition: { type: "new_issue" },
            throttleSeconds: 0,
            enabled: true,
            actions: [{ type: "webhook", url: "https://hook.example.invalid/503" }],
          })

          yield* store.record({
            ruleId: rule.id,
            ruleName: rule.name,
            actions: rule.actions,
            projectId: p1,
            issueId: issueId(51),
            eventId: eventId(402),
            condition: rule.condition,
            observed: 1,
            firedAt: 1_700_040_100,
          })

          const calls = { count: 0 }
          const fiber = yield* Effect.forkChild(
            Layer.launch(deliveryConsumer({ pollMilliseconds: 20, maxAttempts: 2 })).pipe(
              Effect.provideService(HttpClient.HttpClient, makeMockHttpClient([429, 503], calls)),
            ),
          )
          try {
            const retrying = yield* waitUntil(
              "首次 429 后回到 pending 等待退避",
              Effect.gen(function* () {
                const rows = yield* outbox.deliveries(p1, {
                  state: Option.some("pending"),
                  limit: 5,
                })
                const row = rows[0]
                return row?.attempts === 1 ? Option.some(row) : Option.none()
              }),
            )
            assert.isTrue(Option.isSome(retrying.lastError))
            if (Option.isSome(retrying.lastError)) {
              assert.strictEqual(retrying.lastError.value, "http_429")
            }

            yield* db
              .execute(
                sql`UPDATE notification_outbox SET available_at = now() - interval '1 second'`,
              )
              .pipe(Effect.orDie)

            const exhausted = yield* waitUntil(
              "第二次 503 耗尽预算后进入 failed 终态",
              Effect.gen(function* () {
                const rows = yield* outbox.deliveries(p1, {
                  state: Option.some("failed"),
                  limit: 5,
                })
                return rows[0] !== undefined ? Option.some(rows[0]) : Option.none()
              }),
            )
            assert.strictEqual(exhausted.attempts, 2)
            assert.isTrue(Option.isSome(exhausted.lastError))
            if (Option.isSome(exhausted.lastError)) {
              assert.strictEqual(exhausted.lastError.value, "http_503")
            }
            assert.strictEqual(calls.count, 2)
          } finally {
            yield* Fiber.interrupt(fiber)
          }
        }),
    )

    test.effect("传输层异常记为 transport_failure，未耗尽前退避重试，达上限转终态 failed", () =>
      Effect.gen(function* () {
        const store = yield* AlertStore
        const outbox = yield* NotificationOutbox
        const p1 = projectId("403")
        const rule = yield* store.createRule({
          projectId: p1,
          name: "传输失败规则",
          condition: { type: "new_issue" },
          throttleSeconds: 0,
          enabled: true,
          actions: [{ type: "webhook", url: "https://hook.example.invalid/net" }],
        })

        yield* store.record({
          ruleId: rule.id,
          ruleName: rule.name,
          actions: rule.actions,
          projectId: p1,
          issueId: issueId(52),
          eventId: eventId(403),
          condition: rule.condition,
          observed: 1,
          firedAt: 1_700_040_200,
        })

        const calls = { count: 0 }
        const fiber = yield* Effect.forkChild(
          Layer.launch(deliveryConsumer({ pollMilliseconds: 20, maxAttempts: 1 })).pipe(
            Effect.provideService(
              HttpClient.HttpClient,
              makeMockHttpClient(["transport_error"], calls),
            ),
          ),
        )
        try {
          const failed = yield* waitUntil(
            "传输失败达到 maxAttempts=1 后转终态 failed",
            Effect.gen(function* () {
              const rows = yield* outbox.deliveries(p1, { state: Option.some("failed"), limit: 5 })
              return rows[0] !== undefined ? Option.some(rows[0]) : Option.none()
            }),
          )
          assert.strictEqual(failed.attempts, 1)
          assert.isTrue(Option.isSome(failed.lastError))
          if (Option.isSome(failed.lastError)) {
            assert.strictEqual(failed.lastError.value, "transport_failure")
          }
          assert.strictEqual(calls.count, 1)
        } finally {
          yield* Fiber.interrupt(fiber)
        }
      }),
    )

    test.effect(
      "领取时 attempts 已超过 maxAttempts 直接 exhaust，不发起外部请求且保留原 last_error",
      () =>
        Effect.gen(function* () {
          const store = yield* AlertStore
          const outbox = yield* NotificationOutbox
          const db = yield* Db
          const p1 = projectId("404")
          const rule = yield* store.createRule({
            projectId: p1,
            name: "超预算耗尽规则",
            condition: { type: "new_issue" },
            throttleSeconds: 0,
            enabled: true,
            actions: [{ type: "webhook", url: "https://hook.example.invalid/exhaust" }],
          })

          yield* store.record({
            ruleId: rule.id,
            ruleName: rule.name,
            actions: rule.actions,
            projectId: p1,
            issueId: issueId(53),
            eventId: eventId(404),
            condition: rule.condition,
            observed: 1,
            firedAt: 1_700_040_300,
          })

          yield* db
            .execute(
              sql`UPDATE notification_outbox
                SET attempts = 2, last_error = 'http_503', state = 'pending', available_at = now() - interval '1 second'
                WHERE rule_id = ${rule.id}::uuid`,
            )
            .pipe(Effect.orDie)

          const calls = { count: 0 }
          const fiber = yield* Effect.forkChild(
            Layer.launch(deliveryConsumer({ pollMilliseconds: 20, maxAttempts: 2 })).pipe(
              Effect.provideService(HttpClient.HttpClient, makeMockHttpClient([200], calls)),
            ),
          )
          try {
            const exhausted = yield* waitUntil(
              "超预算投递经 exhaust 进入 failed 终态",
              Effect.gen(function* () {
                const rows = yield* outbox.deliveries(p1, {
                  state: Option.some("failed"),
                  limit: 5,
                })
                return rows[0] !== undefined ? Option.some(rows[0]) : Option.none()
              }),
            )
            assert.strictEqual(exhausted.attempts, 3)
            assert.deepStrictEqual(exhausted.lastError, Option.some("http_503"))
            assert.strictEqual(calls.count, 0, "超预算耗尽时不得再发起 Webhook HTTP 请求")
          } finally {
            yield* Fiber.interrupt(fiber)
          }
        }),
    )
  },
)
