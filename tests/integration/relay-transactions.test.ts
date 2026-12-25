import { assert } from "@effect/vitest"
import {
  InvalidPayload,
  RateLimited,
  TraceIdSchema,
  type EventId,
  type ProjectId,
} from "@watchpost/contract"
import { decodeJson, makeDecoder, nowSeconds, waitUntil } from "@watchpost/testing/effect"
import { Effect, Option } from "effect"

import {
  buildEnvelope,
  buildEventEnvelope,
  makeEventId,
  messagePayload,
} from "../shared/envelope.ts"
import { sumUsageBuckets } from "../shared/usage.ts"
import { EndToEndEnv, type TenantClient, withEndToEnd } from "./harness.ts"
import { outcomeQuantity, readOutcomeRows } from "./outcomes.ts"

const TRACE_ID = makeDecoder(TraceIdSchema)("1391e2e599eb4dc79d7a13112db3be2a")
const SPAN_ID = "a1b2c3d4e5f60718"

const buildTransactionEnvelope = (
  eventId: string,
  payload: Readonly<Record<string, unknown>>,
): string => buildEnvelope({ event_id: eventId }, [{ header: { type: "transaction" }, payload }])

const transactionPayload = (eventId: string, now: number): Record<string, unknown> => ({
  event_id: eventId,
  transaction: "GET /checkout",
  start_timestamp: now - 1,
  timestamp: now,
  contexts: { trace: { trace_id: TRACE_ID, span_id: SPAN_ID, op: "http.server" } },
  spans: [],
})

const waitForTransactionSpan = (client: TenantClient, projectId: ProjectId, eventId: EventId) =>
  waitUntil(
    "transaction 落库为根 span",
    client.api.traces.getTrace({ params: { projectId, traceId: TRACE_ID } }).pipe(
      Effect.map((trace) =>
        Option.fromUndefinedOr(trace.spans.find((item) => item.transaction_event_id === eventId)),
      ),
      Effect.catchTag("NotFoundError", () => Effect.succeedNone),
      Effect.orDie,
    ),
  )

withEndToEnd("跨应用闭环：Relay Transaction 入站、事务配额与 trace 校验", (test) => {
  test.effect("合法 transaction 经事务队列落库并独立受事务配额约束，不拦截普通错误事件", () =>
    Effect.gen(function* () {
      const env = yield* EndToEndEnv
      const tenant = yield* env.provisionTenant()
      const client = yield* env.forTenant(tenant)
      const now = yield* nowSeconds

      const config = yield* client.api.projects.updateProjectConfig({
        params: { projectId: tenant.projectId },
        payload: { transactionQuotaPerHour: Option.some(1) },
      })
      assert.deepStrictEqual(config.transactionQuotaPerHour, Option.some(1))

      const acceptedId = makeEventId(0x801)
      yield* client.sendEventOk(
        buildTransactionEnvelope(acceptedId, transactionPayload(acceptedId, now)),
      )
      const span = yield* waitForTransactionSpan(client, tenant.projectId, acceptedId)
      assert.isTrue(span.is_transaction)
      assert.deepStrictEqual(span.op, Option.some("http.server"))
      assert.deepStrictEqual(span.description, Option.some("GET /checkout"))

      const limitedId = makeEventId(0x802)
      const limited = yield* client.sendEnvelope(
        buildTransactionEnvelope(limitedId, transactionPayload(limitedId, now)),
      )
      assert.strictEqual(limited.status, 429)
      const problem = yield* decodeJson(RateLimited, limited.text)
      assert.strictEqual(problem.limit, 1)
      assert.isAbove(problem.retry_after, 0)
      assert.match(
        limited.headers.get("x-sentry-rate-limits") ?? "",
        /^\d+:transaction:project:quota_exceeded$/u,
      )
      const limitedErr = yield* Effect.flip(
        client.api.events.getEvent({
          params: { projectId: tenant.projectId, eventId: limitedId },
        }),
      )
      assert.strictEqual(limitedErr._tag, "NotFoundError")

      const eventId = makeEventId(0x803)
      yield* client.sendEventOk(
        buildEventEnvelope(
          eventId,
          messagePayload({ timestamp: now, formatted: "event under transaction quota" }),
        ),
      )
      const stored = yield* client.waitForEvent(eventId)
      assert.strictEqual(stored.event.type, "error")

      const usage = yield* client.api.usage.getUsage({
        params: { projectId: tenant.projectId },
        query: {},
      })
      assert.deepStrictEqual(sumUsageBuckets(usage.buckets), {
        accepted: 2,
        rateLimited: 1,
        invalid: 0,
        clientDiscard: 0,
      })

      const rows = yield* readOutcomeRows(tenant.projectId)
      assert.strictEqual(
        outcomeQuantity(rows, { outcome: "accepted", reason: "", category: "transaction" }),
        1,
      )
      assert.strictEqual(
        outcomeQuantity(rows, {
          outcome: "rate_limited",
          reason: "quota_exceeded",
          category: "transaction",
        }),
        1,
      )
      assert.strictEqual(
        outcomeQuantity(rows, { outcome: "accepted", reason: "", category: "error" }),
        1,
      )
    }),
  )

  test.effect("缺少合法 trace 上下文的 transaction 返回 400 并记 invalid_transaction", () =>
    Effect.gen(function* () {
      const env = yield* EndToEndEnv
      const tenant = yield* env.provisionTenant()
      const client = yield* env.forTenant(tenant)
      const now = yield* nowSeconds
      const eventId = makeEventId(0x804)

      const rejected = yield* client.sendEnvelope(
        buildTransactionEnvelope(eventId, {
          event_id: eventId,
          transaction: "GET /broken",
          start_timestamp: now - 1,
          timestamp: now,
          contexts: {},
        }),
      )
      assert.strictEqual(rejected.status, 400)
      const problem = yield* decodeJson(InvalidPayload, rejected.text)
      assert.strictEqual(problem.reason, "InvalidTransactionTraceContext")
      const missingErr = yield* Effect.flip(
        client.api.events.getEvent({
          params: { projectId: tenant.projectId, eventId },
        }),
      )
      assert.strictEqual(missingErr._tag, "NotFoundError")

      const usage = yield* client.api.usage.getUsage({
        params: { projectId: tenant.projectId },
        query: {},
      })
      assert.strictEqual(sumUsageBuckets(usage.buckets).accepted, 0)

      const rows = yield* readOutcomeRows(tenant.projectId)
      assert.strictEqual(
        outcomeQuantity(rows, {
          outcome: "invalid",
          reason: "invalid_transaction",
          category: "transaction",
        }),
        1,
      )
    }),
  )
})
