import { assert } from "@effect/vitest"
import { NotificationPayloadSchema } from "@watchpost/alerts"
import { DateTime, Effect, Option, Schema } from "effect"

import { EndToEndEnv, waitUntil, withEndToEnd } from "./harness.ts"

const AlertRuleViewSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  enabled: Schema.Boolean,
  hits: Schema.Int,
})

const AlertHitListSchema = Schema.Struct({
  hits: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      ruleId: Schema.String,
      issueId: Schema.String,
      eventId: Schema.String,
      observed: Schema.Int,
    }),
  ),
})

const DeliveryViewSchema = Schema.Struct({
  id: Schema.String,
  ruleId: Schema.String,
  hitId: Schema.String,
  issueId: Schema.String,
  state: Schema.Literals(["pending", "processing", "delivered", "failed"]),
  attempts: Schema.Int,
  lastError: Schema.OptionFromNullOr(Schema.String),
  deliveredAt: Schema.OptionFromNullOr(Schema.Finite),
})

const AlertDeliveryListSchema = Schema.Struct({
  deliveries: Schema.Array(DeliveryViewSchema),
})

const stringifyJson = (value: unknown): string => JSON.stringify(value)

const buildAlertEventEnvelope = (eventId: string, message: string, timestamp: number): string =>
  `${stringifyJson({ event_id: eventId })}\n${stringifyJson({ type: "event" })}\n${stringifyJson({
    event_id: eventId,
    timestamp,
    level: "error",
    environment: "prod",
    message: { formatted: message },
  })}\n`

withEndToEnd("跨应用闭环：告警规则、事实流求值、Webhook 投递与失败手动重试", (test) => {
  test.effect(
    "创建新问题规则后，Relay 上报经事实流过窗触发真实 Webhook 投递并可通过 API 查命中与投递",
    () =>
      Effect.gen(function* () {
        const env = yield* EndToEndEnv
        const tenant = yield* env.provisionTenant()
        const authHeaders = { authorization: `Bearer ${tenant.token}` }

        const rule = yield* env.apiJson(
          AlertRuleViewSchema,
          `/api/${tenant.projectId}/alert-rules`,
          {
            method: "POST",
            headers: { ...authHeaders, "content-type": "application/json" },
            body: stringifyJson({
              name: "新问题即时告警",
              condition: { type: "new_issue" },
              throttleSeconds: 0,
              enabled: true,
              actions: [{ type: "webhook", url: env.webhook.url }],
            }),
          },
        )

        const now = DateTime.toEpochMillis(yield* DateTime.now) / 1000
        const eventId = "40000000000040008000000000000001"
        const relayResponse = yield* env.relayFetch(`/api/${tenant.projectId}/envelope/`, {
          method: "POST",
          headers: {
            "content-type": "application/x-sentry-envelope",
            "x-sentry-auth": `Sentry sentry_version=7, sentry_key=${tenant.publicKey}`,
          },
          body: buildAlertEventEnvelope(eventId, "payment gateway unreachable", now),
        })
        assert.strictEqual(relayResponse.status, 200, relayResponse.text)

        const delivered = yield* waitUntil(
          "告警命中并完成真实 Webhook 投递",
          Effect.gen(function* () {
            const list = yield* env.apiJson(
              AlertDeliveryListSchema,
              `/api/${tenant.projectId}/alert-deliveries?state=delivered`,
              { headers: authHeaders },
            )
            return Option.fromUndefinedOr(list.deliveries[0])
          }),
          { timeoutMs: 15_000 },
        )

        assert.strictEqual(delivered.ruleId, rule.id)
        assert.strictEqual(delivered.state, "delivered")
        assert.strictEqual(delivered.attempts, 1)
        assert.isTrue(Option.isSome(delivered.deliveredAt))

        const requests = env.webhook.received()
        assert.strictEqual(requests.length, 1, "Webhook 应准确收到 1 次 POST 请求")
        const request = requests[0]
        assert.isDefined(request)
        assert.strictEqual(request.method, "POST")
        assert.strictEqual(request.headers["x-watchpost-delivery"], delivered.id)

        const payload = yield* Schema.decodeEffect(
          Schema.fromJsonString(NotificationPayloadSchema),
        )(request.body).pipe(Effect.orDie)
        assert.strictEqual(payload.version, 1)
        assert.strictEqual(payload.rule.id, rule.id)
        assert.strictEqual(payload.rule.name, "新问题即时告警")
        assert.strictEqual(payload.project_id, tenant.projectId)
        assert.strictEqual(payload.event_id, eventId)
        assert.strictEqual(payload.condition.type, "new_issue")

        const hits = yield* env.apiJson(AlertHitListSchema, `/api/${tenant.projectId}/alert-hits`, {
          headers: authHeaders,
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
      const authHeaders = { authorization: `Bearer ${tenant.token}` }

      env.webhook.enqueueStatuses([400, 200])

      yield* env.apiJson(AlertRuleViewSchema, `/api/${tenant.projectId}/alert-rules`, {
        method: "POST",
        headers: { ...authHeaders, "content-type": "application/json" },
        body: stringifyJson({
          name: "终态与手动重试验证",
          condition: { type: "new_issue" },
          throttleSeconds: 0,
          enabled: true,
          actions: [{ type: "webhook", url: env.webhook.url }],
        }),
      })

      const now = DateTime.toEpochMillis(yield* DateTime.now) / 1000
      const eventId = "40000000000040008000000000000002"
      const relayResponse = yield* env.relayFetch(`/api/${tenant.projectId}/envelope/`, {
        method: "POST",
        headers: {
          "content-type": "application/x-sentry-envelope",
          "x-sentry-auth": `Sentry sentry_version=7, sentry_key=${tenant.publicKey}`,
        },
        body: buildAlertEventEnvelope(eventId, "webhook terminal 400 check", now),
      })
      assert.strictEqual(relayResponse.status, 200, relayResponse.text)

      const failed = yield* waitUntil(
        "400 响应使投递直接进入终态 failed",
        Effect.gen(function* () {
          const list = yield* env.apiJson(
            AlertDeliveryListSchema,
            `/api/${tenant.projectId}/alert-deliveries?state=failed`,
            { headers: authHeaders },
          )
          return Option.fromUndefinedOr(list.deliveries[0])
        }),
        { timeoutMs: 15_000 },
      )

      assert.strictEqual(failed.attempts, 1, "非 429 的 4xx 为终态，不应触发退避重试")
      assert.deepStrictEqual(failed.lastError, Option.some("http_400"))
      assert.strictEqual(env.webhook.received().length, 1, "终态 400 后 Webhook 只能被请求 1 次")

      const retried = yield* env.apiJson(
        DeliveryViewSchema,
        `/api/${tenant.projectId}/alert-deliveries/${failed.id}/retry`,
        {
          method: "POST",
          headers: authHeaders,
        },
      )
      assert.strictEqual(retried.state, "pending", "手动重试应将状态复位为 pending")
      assert.strictEqual(retried.attempts, 0, "手动重试应将 attempts 归零")

      const recovered = yield* waitUntil(
        "手动重试后由 deliveryConsumer 投递成功",
        Effect.gen(function* () {
          const list = yield* env.apiJson(
            AlertDeliveryListSchema,
            `/api/${tenant.projectId}/alert-deliveries?state=delivered`,
            { headers: authHeaders },
          )
          return Option.fromUndefinedOr(list.deliveries.find((item) => item.id === failed.id))
        }),
        { timeoutMs: 10_000 },
      )

      assert.strictEqual(recovered.state, "delivered")
      assert.strictEqual(recovered.attempts, 1)
      assert.isTrue(Option.isSome(recovered.deliveredAt))
      assert.strictEqual(env.webhook.received().length, 2)
      assert.strictEqual(env.webhook.received()[1]?.headers["x-watchpost-delivery"], failed.id)
    }),
  )
})
