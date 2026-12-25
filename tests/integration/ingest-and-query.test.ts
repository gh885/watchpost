import { gzipSync } from "node:zlib"

import { assert } from "@effect/vitest"
import * as Sentry from "@sentry/node"
import { EventIdSchema, type EventId } from "@watchpost/contract"
import { decodeJson, makeDecoder, nowSeconds } from "@watchpost/testing/effect"
import { Effect, Schema } from "effect"

import { buildEventEnvelope, errorPayload, makeEventId } from "../shared/envelope.ts"
import { sumUsageBuckets } from "../shared/usage.ts"
import { EndToEndEnv, waitForInboxDrained, withEndToEnd } from "./harness.ts"

const RelayAckSchema = Schema.Struct({ id: Schema.NullOr(Schema.String) })
const decodeEventId = makeDecoder(EventIdSchema)

const sendWithNodeSdk = (dsn: string) =>
  Effect.promise(async () => {
    const client = new Sentry.NodeClient({
      dsn,
      transport: Sentry.makeNodeTransport,
      stackParser: Sentry.defaultStackParser,
      integrations: [],
      environment: "prod",
      release: "sdk-e2e@1.0.0",
    })
    try {
      const scope = new Sentry.Scope()
      scope.setClient(client)
      client.init()
      scope.setUser({ id: "u-42", email: "alice@example.com", ip_address: "203.0.113.10" })
      scope.setTag("service", "checkout")
      scope.setExtras({
        password: "super-secret-password",
        api_key: "sk_live_0123456789abcdef",
        custom_order_id: "ord-999",
      })
      const eventId = scope.captureException(new TypeError("checkout total is undefined"))
      const flushed = await client.flush(5_000)
      return { eventId, flushed }
    } finally {
      await client.close(2_000)
    }
  })

withEndToEnd("跨应用闭环：SDK 与 Gzip Envelope 接入、脱敏、归组与 API 查询", (test) => {
  test.effect("真实 @sentry/node SDK 直连 Relay 上报后落库、脱敏并可通过 API 完整读取", () =>
    Effect.gen(function* () {
      const env = yield* EndToEndEnv
      const tenant = yield* env.provisionTenant()
      const client = yield* env.forTenant(tenant)

      const sent = yield* sendWithNodeSdk(tenant.dsn)
      assert.isTrue(sent.flushed, "SDK flush 应成功送达本地 Relay")
      assert.isDefined(sent.eventId, "SDK 应返回已上报的 event_id")
      const eventId = decodeEventId(sent.eventId)

      const stored = yield* client.waitForEvent(eventId, "SDK 事件落库并可通过 API 读取")
      assert.strictEqual(stored.event.event_id, eventId)
      assert.strictEqual(stored.event.environment, "prod")
      assert.strictEqual(stored.event.release, "sdk-e2e@1.0.0")
      assert.strictEqual(stored.event.user?.email, "alice@example.com")
      assert.deepStrictEqual(stored.raw.tags, { service: "checkout" })

      const expectedExtra = {
        password: "[Filtered]",
        api_key: "[Filtered]",
        custom_order_id: "ord-999",
      }
      assert.deepStrictEqual(
        stored.raw.extra,
        expectedExtra,
        "敏感字段应在落库前脱敏，普通扩展字段应原样保留",
      )

      const raw = yield* client.api.events.getRawEvent({
        params: { projectId: tenant.projectId, eventId },
      })
      assert.deepStrictEqual(raw.extra, expectedExtra)
      assert.isDefined(raw.sdk, "raw 事件应保留 SDK 原始元数据")

      const listed = yield* client.api.issues.listIssues({
        params: { projectId: tenant.projectId },
        query: {},
      })
      assert.strictEqual(listed.issues.length, 1)
      const issue = listed.issues[0]
      assert.isDefined(issue)
      assert.strictEqual(issue.id, stored.issue_id)
      assert.strictEqual(issue.count, 1)
      assert.strictEqual(issue.status, "unresolved")

      const usage = yield* client.api.usage.getUsage({
        params: { projectId: tenant.projectId },
        query: {},
      })
      assert.strictEqual(sumUsageBuckets(usage.buckets).accepted, 1, "项目用量应记录 1 条 accepted")
    }),
  )

  test.effect("Gzip Envelope 同源错误归入同一 Issue，重复 event_id 幂等不重复计数", () =>
    Effect.gen(function* () {
      const env = yield* EndToEndEnv
      const tenant = yield* env.provisionTenant()
      const client = yield* env.forTenant(tenant)
      const now = yield* nowSeconds

      const postGzip = Effect.fnUntraced(function* (eventId: EventId, timestamp: number) {
        const payload = errorPayload({
          timestamp,
          type: "ReferenceError",
          value: "cart is not defined",
          frames: [
            {
              filename: "app/checkout.js",
              function: "submitOrder",
              lineno: 42,
              colno: 13,
              in_app: true,
            },
          ],
        })
        const response = yield* client.sendEventOk(
          gzipSync(Buffer.from(buildEventEnvelope(eventId, payload), "utf8")),
          { "content-encoding": "gzip" },
        )
        assert.strictEqual((yield* decodeJson(RelayAckSchema, response.text)).id, eventId)
      })

      const firstId = makeEventId(0x101)
      const secondId = makeEventId(0x102)
      yield* postGzip(firstId, now - 2)
      yield* postGzip(secondId, now - 1)

      const issue = yield* client.waitForIssue(
        "两条不同 event_id 归组到同一 Issue 且 count=2",
        (issues) => (issues.length === 1 && issues[0]?.count === 2 ? issues[0] : undefined),
      )

      yield* postGzip(secondId, now - 1)
      yield* waitForInboxDrained("重复 event_id 经 worker 消费完毕")

      const events = yield* client.api.events.listEvents({
        params: { projectId: tenant.projectId },
        query: { issueId: issue.id },
      })
      assert.strictEqual(events.events.length, 2, "重复 event_id 不应新增事件行")
      assert.deepStrictEqual(events.events.map((item) => item.event_id).toSorted(), [
        firstId,
        secondId,
      ])
      const latestIssue = yield* client.api.issues.getIssue({
        params: { projectId: tenant.projectId, issueId: issue.id },
        query: {},
      })
      assert.strictEqual(latestIssue.count, 2, "重复 event_id 不应重复累加 Issue 计数")
    }),
  )
})
