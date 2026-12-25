import { assert } from "@effect/vitest"
import { NotificationPayloadSchema, type DeliveryRecord } from "@watchpost/alerts"
import type { EventId, ProjectId } from "@watchpost/contract"
import { decodeJson, expectSome, nowSeconds, waitUntil } from "@watchpost/testing/effect"
import { Effect, Option } from "effect"

import { buildEventEnvelope, makeEventId, messagePayload } from "../shared/envelope.ts"
import { flushActionLogCommitWindow } from "../shared/stack.ts"
import { EndToEndEnv, type TenantClient, withEndToEnd } from "./harness.ts"

const createRule = (client: TenantClient, projectId: ProjectId, name: string, url: string) =>
  client.api.alerts.createAlertRule({
    params: { projectId },
    payload: {
      name,
      condition: { type: "new_issue" },
      throttleSeconds: 0,
      enabled: true,
      actions: [{ type: "webhook", url }],
    },
  })

const sendEvent = (client: TenantClient, eventId: EventId, formatted: string) =>
  Effect.flatMap(nowSeconds, (timestamp) =>
    client.sendEventOk(buildEventEnvelope(eventId, messagePayload({ timestamp, formatted }))),
  )

const waitDelivery = (
  client: TenantClient,
  projectId: ProjectId,
  state: "delivered" | "failed",
  label: string,
  match: (item: DeliveryRecord) => boolean = () => true,
  timeoutMs = 15_000,
) =>
  waitUntil(
    label,
    client.api.alerts.listAlertDeliveries({ params: { projectId }, query: { state } }).pipe(
      Effect.map((listed) => Option.fromUndefinedOr(listed.deliveries.find(match))),
      Effect.orDie,
    ),
    { timeoutMs },
  )

withEndToEnd("跨应用闭环：告警规则、事实流求值、Webhook 投递与失败手动重试", (test) => {
  test.effect(
    "创建新问题规则后，Relay 上报经事实流过窗触发真实 Webhook 投递并可通过 API 查命中与投递",
    () =>
      Effect.gen(function* () {
        const env = yield* EndToEndEnv
        const tenant = yield* env.provisionTenant()
        const client = yield* env.forTenant(tenant)

        const rule = yield* createRule(client, tenant.projectId, "新问题即时告警", env.webhook.url)
        const eventId = makeEventId(0x401)
        yield* sendEvent(client, eventId, "payment gateway unreachable")
        yield* client.waitForEvent(eventId)
        yield* flushActionLogCommitWindow

        const delivered = yield* waitDelivery(
          client,
          tenant.projectId,
          "delivered",
          "告警命中并完成真实 Webhook 投递",
        )
        assert.strictEqual(delivered.ruleId, rule.id)
        assert.strictEqual(delivered.state, "delivered")
        assert.strictEqual(delivered.attempts, 1)
        expectSome(delivered.deliveredAt)

        const requests = env.webhook.received()
        assert.strictEqual(requests.length, 1, "Webhook 应准确收到 1 次 POST 请求")
        const request = requests[0]
        assert.isDefined(request)
        assert.strictEqual(request.method, "POST")
        assert.strictEqual(request.headers["x-watchpost-delivery"], delivered.id)

        const payload = yield* decodeJson(NotificationPayloadSchema, request.body)
        assert.strictEqual(payload.version, 1)
        assert.strictEqual(payload.rule.id, rule.id)
        assert.strictEqual(payload.rule.name, "新问题即时告警")
        assert.strictEqual(payload.project_id, tenant.projectId)
        assert.strictEqual(payload.event_id, eventId)
        assert.strictEqual(payload.condition.type, "new_issue")

        const hits = yield* client.api.alerts.listAlertHits({
          params: { projectId: tenant.projectId },
          query: {},
        })
        assert.strictEqual(hits.hits.length, 1)
        assert.strictEqual(hits.hits[0]?.ruleId, rule.id)
        assert.strictEqual(hits.hits[0]?.eventId, eventId)
      }),
  )

  test.effect("Webhook 返回 400 直接进入终态 failed 不重试，经 API 手动重试后投递成功", () =>
    Effect.gen(function* () {
      const env = yield* EndToEndEnv
      const tenant = yield* env.provisionTenant()
      const client = yield* env.forTenant(tenant)
      env.webhook.enqueueStatuses([400, 200])
      yield* createRule(client, tenant.projectId, "终态与手动重试验证", env.webhook.url)

      const eventId = makeEventId(0x402)
      yield* sendEvent(client, eventId, "webhook terminal 400 check")
      yield* client.waitForEvent(eventId)
      yield* flushActionLogCommitWindow

      const failed = yield* waitDelivery(
        client,
        tenant.projectId,
        "failed",
        "400 响应使投递直接进入终态 failed",
      )
      assert.strictEqual(failed.attempts, 1, "非 429 的 4xx 为终态，不应触发退避重试")
      assert.deepStrictEqual(failed.lastError, Option.some("http_400"))
      assert.strictEqual(env.webhook.received().length, 1, "终态 400 后 Webhook 只能被请求 1 次")

      const retried = yield* client.api.alerts.retryAlertDelivery({
        params: { projectId: tenant.projectId, deliveryId: failed.id },
      })
      assert.strictEqual(retried.state, "pending", "手动重试应将状态复位为 pending")
      assert.strictEqual(retried.attempts, 0, "手动重试应将 attempts 归零")

      const recovered = yield* waitDelivery(
        client,
        tenant.projectId,
        "delivered",
        "手动重试后由 deliveryConsumer 投递成功",
        (item) => item.id === failed.id,
        10_000,
      )
      assert.strictEqual(recovered.state, "delivered")
      assert.strictEqual(recovered.attempts, 1)
      expectSome(recovered.deliveredAt)
      assert.strictEqual(env.webhook.received().length, 2)
      assert.strictEqual(env.webhook.received()[1]?.headers["x-watchpost-delivery"], failed.id)
    }),
  )
})
