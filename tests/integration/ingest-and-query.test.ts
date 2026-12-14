import { gzipSync } from "node:zlib"

import { assert } from "@effect/vitest"
import * as Sentry from "@sentry/node"
import { EventSummarySchema, StoredEventSchema } from "@watchpost/eventstore/model"
import { IssueSchema } from "@watchpost/issues/model"
import { DateTime, Effect, Option, Schema } from "effect"

import { EndToEndEnv, waitUntil, withEndToEnd } from "./harness.ts"

const IssueListResponseSchema = Schema.Struct({
  issues: Schema.Array(IssueSchema),
})

const EventListResponseSchema = Schema.Struct({
  events: Schema.Array(EventSummarySchema),
})

const UsageResponseSchema = Schema.Struct({
  buckets: Schema.Array(
    Schema.Struct({
      start: Schema.Finite,
      accepted: Schema.Int,
      rate_limited: Schema.Int,
      invalid: Schema.Int,
      client_discard: Schema.Int,
    }),
  ),
  quota: Schema.OptionFromNullOr(Schema.Int),
})

const RelayAckSchema = Schema.Struct({
  id: Schema.NullOr(Schema.String),
})

const RawEventRecordSchema = Schema.Record(Schema.String, Schema.Unknown)

const stringifyJson = (value: unknown): string => JSON.stringify(value)

const buildEventEnvelope = (
  eventId: string,
  payload: Readonly<Record<string, unknown>>,
): string => {
  const body = stringifyJson({ event_id: eventId, ...payload })
  return `${stringifyJson({ event_id: eventId })}\n${stringifyJson({ type: "event" })}\n${body}\n`
}

const sendWithNodeSdk = Effect.fnUntraced(function* (dsn: string) {
  return yield* Effect.promise(async () => {
    const client = new Sentry.NodeClient({
      dsn,
      transport: Sentry.makeNodeTransport,
      stackParser: Sentry.defaultStackParser,
      integrations: [],
      environment: "prod",
      release: "sdk-e2e@1.0.0",
    })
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
    const error = new TypeError("checkout total is undefined")
    const eventId = scope.captureException(error)
    const flushed = await client.flush(5_000)
    await client.close(2_000)
    return { eventId, flushed }
  })
})

withEndToEnd("跨应用闭环：SDK 与 Gzip Envelope 接入、脱敏、归组与 API 查询", (test) => {
  test.effect("真实 @sentry/node SDK 直连 Relay 上报后落库、脱敏并可通过 API 完整读取", () =>
    Effect.gen(function* () {
      const env = yield* EndToEndEnv
      const tenant = yield* env.provisionTenant()
      const authHeaders = { authorization: `Bearer ${tenant.token}` }

      const sent = yield* sendWithNodeSdk(tenant.dsn)
      assert.isTrue(sent.flushed, "SDK flush 应成功送达本地 Relay")
      assert.isDefined(sent.eventId, "SDK 应返回已上报的 event_id")
      const eventId = sent.eventId

      const stored = yield* waitUntil(
        "SDK 事件落库并可通过 API 读取",
        Effect.gen(function* () {
          const response = yield* env.apiFetch(`/api/${tenant.projectId}/events/${eventId}`, {
            headers: authHeaders,
          })
          if (response.status === 404) return Option.none()
          if (response.status !== 200) {
            return yield* Effect.die(
              new Error(`查询事件异常：HTTP ${response.status} ${response.text}`),
            )
          }
          const decoded = yield* Schema.decodeEffect(Schema.fromJsonString(StoredEventSchema))(
            response.text,
          ).pipe(Effect.orDie)
          return Option.some(decoded)
        }),
      )

      assert.strictEqual(stored.event.event_id, eventId)
      assert.strictEqual(stored.event.environment, "prod")
      assert.strictEqual(stored.event.release, "sdk-e2e@1.0.0")
      assert.deepStrictEqual(
        stored.raw.extra,
        {
          password: "[Filtered]",
          api_key: "[Filtered]",
          custom_order_id: "ord-999",
        },
        "敏感字段应在落库前脱敏，普通扩展字段应原样保留",
      )

      const raw = yield* env.apiJson(
        RawEventRecordSchema,
        `/api/${tenant.projectId}/events/${eventId}/json`,
        { headers: authHeaders },
      )
      assert.deepStrictEqual(raw.extra, {
        password: "[Filtered]",
        api_key: "[Filtered]",
        custom_order_id: "ord-999",
      })
      assert.isDefined(raw.sdk, "raw 事件应保留 SDK 原始元数据")

      const listedIssues = yield* env.apiJson(
        IssueListResponseSchema,
        `/api/${tenant.projectId}/issues`,
        { headers: authHeaders },
      )
      assert.strictEqual(listedIssues.issues.length, 1)
      const issue = listedIssues.issues[0]
      assert.isDefined(issue)
      assert.strictEqual(issue.id, stored.issue_id)
      assert.strictEqual(issue.count, 1)

      const detail = yield* env.apiJson(
        IssueSchema,
        `/api/${tenant.projectId}/issues/${stored.issue_id}`,
        { headers: authHeaders },
      )
      assert.strictEqual(detail.count, 1)
      assert.strictEqual(detail.status, "unresolved")

      const usage = yield* env.apiJson(UsageResponseSchema, `/api/${tenant.projectId}/usage`, {
        headers: authHeaders,
      })
      const acceptedTotal = usage.buckets.reduce((sum, bucket) => sum + bucket.accepted, 0)
      assert.strictEqual(acceptedTotal, 1, "项目用量应记录 1 条 accepted")
    }),
  )

  test.effect("Gzip Envelope 同源错误归入同一 Issue，重复 event_id 幂等不重复计数", () =>
    Effect.gen(function* () {
      const env = yield* EndToEndEnv
      const tenant = yield* env.provisionTenant()
      const authHeaders = { authorization: `Bearer ${tenant.token}` }
      const now = DateTime.toEpochMillis(yield* DateTime.now) / 1000

      const postGzipEvent = (eventId: string, timestamp: number) =>
        Effect.gen(function* () {
          const envelope = buildEventEnvelope(eventId, {
            timestamp,
            level: "error",
            environment: "prod",
            exception: {
              values: [
                {
                  type: "ReferenceError",
                  value: "cart is not defined",
                  stacktrace: {
                    frames: [
                      {
                        filename: "app/checkout.js",
                        function: "submitOrder",
                        lineno: 42,
                        colno: 13,
                        in_app: true,
                      },
                    ],
                  },
                },
              ],
            },
          })
          const compressed = gzipSync(Buffer.from(envelope, "utf8"))
          const response = yield* env.relayFetch(`/api/${tenant.projectId}/envelope/`, {
            method: "POST",
            headers: {
              "content-type": "application/x-sentry-envelope",
              "content-encoding": "gzip",
              "x-sentry-auth": `Sentry sentry_version=7, sentry_key=${tenant.publicKey}`,
            },
            body: compressed,
          })
          assert.strictEqual(response.status, 200, `Relay 应接收 gzip envelope：${response.text}`)
          const ack = yield* Schema.decodeEffect(Schema.fromJsonString(RelayAckSchema))(
            response.text,
          ).pipe(Effect.orDie)
          assert.strictEqual(ack.id, eventId)
        })

      const firstId = "10000000000040008000000000000001"
      const secondId = "10000000000040008000000000000002"

      yield* postGzipEvent(firstId, now - 2)
      yield* postGzipEvent(secondId, now - 1)
      yield* postGzipEvent(secondId, now - 1)

      const issue = yield* waitUntil(
        "两条不同 event_id 归组到同一 Issue 且 count=2",
        Effect.gen(function* () {
          const listed = yield* env.apiJson(
            IssueListResponseSchema,
            `/api/${tenant.projectId}/issues`,
            { headers: authHeaders },
          )
          const first = listed.issues[0]
          if (listed.issues.length === 1 && first?.count === 2) {
            return Option.some(first)
          }
          return Option.none()
        }),
      )

      const events = yield* env.apiJson(
        EventListResponseSchema,
        `/api/${tenant.projectId}/events?issueId=${issue.id}`,
        { headers: authHeaders },
      )
      assert.strictEqual(events.events.length, 2, "重复 event_id 不应新增事件行")
      assert.deepStrictEqual(events.events.map((item) => item.event_id).toSorted(), [
        firstId,
        secondId,
      ])

      const refreshed = yield* env.apiJson(
        IssueSchema,
        `/api/${tenant.projectId}/issues/${issue.id}`,
        { headers: authHeaders },
      )
      assert.strictEqual(refreshed.count, 2, "重复 event_id 不应重复累加 Issue 计数")
    }),
  )
})
