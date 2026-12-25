import { assert, describe } from "@effect/vitest"
import {
  InvalidEnvelope,
  InvalidPayload,
  PayloadTooLarge,
  UnsupportedProtocolVersion,
} from "@watchpost/contract"
import { decodeJson, nowSeconds } from "@watchpost/testing/effect"
import { Effect, Option, Schema } from "effect"

import {
  CronPingPayloadSchema,
  CronPingResponseSchema,
} from "../../apps/relay/src/crons/handler.ts"
import {
  buildEnvelope,
  buildEventEnvelope,
  makeEventId,
  messagePayload,
} from "../shared/envelope.ts"
import { sumUsageBuckets } from "../shared/usage.ts"
import { EndToEndEnv, withEndToEnd } from "./harness.ts"
import { outcomeQuantity, readOutcomeRows } from "./outcomes.ts"

const encodeCronPing = Schema.encodeEffect(CronPingPayloadSchema)

const MAX_BODY_BYTES = 1024 * 1024

const buildOversizedEventEnvelope = (eventId: string): string => {
  const prefix = `${JSON.stringify({ event_id: eventId })}\n${JSON.stringify({ type: "event" })}\n`
  const payloadLength = MAX_BODY_BYTES - prefix.length - 1
  const base = { level: "error", message: { formatted: "oversized" }, pad: "" }
  const pad = "x".repeat(payloadLength - JSON.stringify(base).length)
  return `${prefix}${JSON.stringify({ ...base, pad })}\n`
}

const MINUTE_SECONDS = 60
const HOUR_SECONDS = 60 * MINUTE_SECONDS
const DAY_SECONDS = 24 * HOUR_SECONDS
const CLOCK_DRIFT_MARGIN_SECONDS = 30

withEndToEnd("跨应用闭环：Relay 协议边界、鉴权、过滤、时钟漂移与 Cron 同步 Ping", (test) => {
  describe("Relay 协议入站与边界", () => {
    test.effect("鉴权缺失、版本不兼容与坏 envelope/载荷返回 RFC 9457 problem 并记非法用量", () =>
      Effect.gen(function* () {
        const env = yield* EndToEndEnv
        const tenant = yield* env.provisionTenant()
        const client = yield* env.forTenant(tenant)

        const unauthenticated = yield* client.sendEnvelope(
          buildEventEnvelope(
            makeEventId(0x701),
            messagePayload({ timestamp: 1, formatted: "auth probe" }),
          ),
          { "x-sentry-auth": "Sentry sentry_version=7" },
        )
        assert.strictEqual(unauthenticated.status, 401)
        assert.include(
          unauthenticated.headers.get("content-type") ?? "",
          "application/problem+json",
        )

        const unsupported = yield* client.sendEnvelope(
          buildEventEnvelope(
            makeEventId(0x702),
            messagePayload({ timestamp: 1, formatted: "version probe" }),
          ),
          { "x-sentry-auth": `Sentry sentry_version=6, sentry_key=${tenant.publicKey}` },
        )
        assert.strictEqual(unsupported.status, 400)
        const unsupportedProblem = yield* decodeJson(UnsupportedProtocolVersion, unsupported.text)
        assert.strictEqual(unsupportedProblem.version, "6")

        const malformedEnvelope = yield* client.sendEnvelope("{}")
        assert.strictEqual(malformedEnvelope.status, 400)
        const envelopeProblem = yield* decodeJson(InvalidEnvelope, malformedEnvelope.text)
        assert.strictEqual(envelopeProblem.code, "EnvelopeHeaderMissingNewline")
        assert.strictEqual(envelopeProblem.offset, 0)

        const malformedPayload = yield* client.sendEnvelope('{}\n{"type":"event"}\nnot-json\n')
        assert.strictEqual(malformedPayload.status, 400)
        const payloadProblem = yield* decodeJson(InvalidPayload, malformedPayload.text)
        assert.strictEqual(payloadProblem.reason, "MalformedPayload")

        const usage = yield* client.api.usage.getUsage({
          params: { projectId: tenant.projectId },
          query: {},
        })
        assert.strictEqual(
          sumUsageBuckets(usage.buckets).invalid,
          2,
          "坏 envelope 与坏载荷各记 1 条 invalid",
        )
        const rows = yield* readOutcomeRows(tenant.projectId)
        assert.strictEqual(
          outcomeQuantity(rows, { outcome: "invalid", reason: "invalid_envelope" }),
          1,
        )
        assert.strictEqual(
          outcomeQuantity(rows, { outcome: "invalid", reason: "invalid_event", category: "error" }),
          1,
        )
      }),
    )

    test.effect("超 100 item、超大请求体与超大事件载荷分别按协议拒绝并记对应原因", () =>
      Effect.gen(function* () {
        const env = yield* EndToEndEnv
        const tenant = yield* env.provisionTenant()
        const client = yield* env.forTenant(tenant)
        const problemSchema = Schema.Struct({ type: Schema.String, detail: Schema.String })

        const tooMany = buildEnvelope(
          {},
          Array.from({ length: 101 }, () => ({
            header: { type: "session" },
            payload: { sid: "1" },
          })),
        )
        const tooManyResponse = yield* client.sendEnvelope(tooMany)
        assert.strictEqual(tooManyResponse.status, 400)
        const tooManyProblem = yield* decodeJson(problemSchema, tooManyResponse.text)
        assert.include(tooManyProblem.type, "invalid-request")
        assert.include(tooManyProblem.detail, "item 数量超过 100 上限")

        const tooLargeResponse = yield* client.sendEnvelope("x".repeat(MAX_BODY_BYTES + 1))
        assert.strictEqual(tooLargeResponse.status, 413)
        const tooLargeProblem = yield* decodeJson(problemSchema, tooLargeResponse.text)
        assert.include(tooLargeProblem.type, "request-too-large")

        const payloadTooLargeResponse = yield* client.sendEnvelope(
          buildOversizedEventEnvelope(makeEventId(0x7ff)),
        )
        assert.strictEqual(payloadTooLargeResponse.status, 413)
        const payloadProblem = yield* decodeJson(PayloadTooLarge, payloadTooLargeResponse.text)
        assert.strictEqual(payloadProblem.limit, MAX_BODY_BYTES)

        const rows = yield* readOutcomeRows(tenant.projectId)
        assert.strictEqual(
          outcomeQuantity(rows, {
            outcome: "invalid",
            reason: "too_many_items",
            category: "error",
          }),
          1,
        )
        assert.strictEqual(
          outcomeQuantity(rows, { outcome: "invalid", reason: "too_large", category: "error" }),
          1,
        )
        assert.strictEqual(
          outcomeQuantity(rows, {
            outcome: "invalid",
            reason: "payload_too_large",
            category: "error",
          }),
          1,
        )
      }),
    )

    test.effect(
      "allowedDomains 拦截返回 403 记 invalid/cors，入站过滤返回 200 记 filtered 且不占配额",
      () =>
        Effect.gen(function* () {
          const env = yield* EndToEndEnv
          const tenant = yield* env.provisionTenant({ eventQuotaPerHour: 1 })
          const client = yield* env.forTenant(tenant)
          const now = yield* nowSeconds

          yield* client.api.projects.updateProjectConfig({
            params: { projectId: tenant.projectId },
            payload: {
              allowedDomains: ["allowed.example"],
              filters: { errorMessages: ["filtered-smoke"] },
            },
          })

          const deniedId = makeEventId(0x703)
          const denied = yield* client.sendEnvelope(
            buildEventEnvelope(
              deniedId,
              messagePayload({ timestamp: now, formatted: "cors probe" }),
            ),
            { origin: "https://evil.example" },
          )
          assert.strictEqual(denied.status, 403)

          const filteredId = makeEventId(0x704)
          const filtered = yield* client.sendEnvelope(
            buildEventEnvelope(
              filteredId,
              messagePayload({ timestamp: now, formatted: "filtered-smoke noise" }),
            ),
            { origin: "https://allowed.example" },
          )
          assert.strictEqual(filtered.status, 200)

          const acceptedId = makeEventId(0x705)
          yield* client.sendEventOk(
            buildEventEnvelope(
              acceptedId,
              messagePayload({ timestamp: now, formatted: "accepted event" }),
            ),
            { origin: "https://allowed.example" },
          )
          yield* client.waitForEvent(acceptedId)
          const filteredErr = yield* Effect.flip(
            client.api.events.getEvent({
              params: { projectId: tenant.projectId, eventId: filteredId },
            }),
          )
          assert.strictEqual(filteredErr._tag, "NotFoundError")
          const deniedErr = yield* Effect.flip(
            client.api.events.getEvent({
              params: { projectId: tenant.projectId, eventId: deniedId },
            }),
          )
          assert.strictEqual(deniedErr._tag, "NotFoundError")

          const usage = yield* client.api.usage.getUsage({
            params: { projectId: tenant.projectId },
            query: {},
          })
          assert.deepStrictEqual(sumUsageBuckets(usage.buckets), {
            accepted: 1,
            rateLimited: 0,
            invalid: 1,
            clientDiscard: 0,
          })
        }),
    )

    test.effect("sent_at 触发时钟漂移修正，超龄事件不修正必拒绝", () =>
      Effect.gen(function* () {
        const env = yield* EndToEndEnv
        const tenant = yield* env.provisionTenant()
        const client = yield* env.forTenant(tenant)
        const now = yield* nowSeconds

        const oldSeconds = now - 100 * DAY_SECONDS
        const driftedId = makeEventId(0x706)
        const driftedEnvelope = buildEnvelope(
          { event_id: driftedId, sent_at: new Date(oldSeconds * 1000).toISOString() },
          [
            {
              header: { type: "event" },
              payload: {
                event_id: driftedId,
                ...messagePayload({ timestamp: oldSeconds, formatted: "clock drift probe" }),
              },
            },
          ],
        )
        yield* client.sendEventOk(driftedEnvelope)
        const stored = yield* client.waitForEvent(driftedId)
        assert.isBelow(
          Math.abs(stored.event.timestamp - now),
          CLOCK_DRIFT_MARGIN_SECONDS,
          "时钟漂移修正后时间戳应对齐服务端时钟",
        )

        const rejected = yield* client.sendEnvelope(
          buildEventEnvelope(
            makeEventId(0x707),
            messagePayload({ timestamp: oldSeconds, formatted: "too old probe" }),
          ),
        )
        assert.strictEqual(rejected.status, 400)
        const problem = yield* decodeJson(InvalidPayload, rejected.text)
        assert.strictEqual(problem.reason, "EventTooOld")
      }),
    )
  })

  describe("Relay Cron 同步 Ping", () => {
    test.effect("Ping 端点鉴权后直写监控状态、拒绝重复终态签到并按结果记录用量", () =>
      Effect.gen(function* () {
        const env = yield* EndToEndEnv
        const tenant = yield* env.provisionTenant()
        const client = yield* env.forTenant(tenant)

        const monitor = yield* client.api.monitors.createCronMonitor({
          params: { projectId: tenant.projectId },
          payload: {
            name: "Nightly Backup",
            slug: "nightly-backup",
            config: {
              schedule: { type: "interval", value: 1, unit: "hour" },
              timezone: "UTC",
              checkin_margin: 1,
              max_runtime: 30,
              failure_issue_threshold: 1,
              recovery_threshold: 1,
            },
          },
        })

        const missing = yield* client.sendCronPing(
          "missing-monitor",
          yield* encodeCronPing({ status: "ok" }),
        )
        assert.strictEqual(missing.status, 404)

        const accepted = yield* client.sendCronPing(
          monitor.slug,
          yield* encodeCronPing({ status: "ok", environment: "prod" }),
        )
        assert.strictEqual(accepted.status, 200, accepted.text)
        const result = yield* decodeJson(CronPingResponseSchema, accepted.text)
        assert.strictEqual(result.status, "ok")
        assert.match(result.id, /^[0-9a-f]{32}$/u)

        const duplicate = yield* client.sendCronPing(
          monitor.slug,
          yield* encodeCronPing({ status: "ok", check_in_id: result.id }),
        )
        assert.strictEqual(duplicate.status, 400)

        const checkIns = yield* client.api.monitors.listCronCheckIns({
          params: { projectId: tenant.projectId, monitorId: monitor.id },
          query: {},
        })
        assert.strictEqual(checkIns.checkins.length, 1)
        assert.strictEqual(checkIns.checkins[0]?.status, "ok")
        assert.strictEqual(checkIns.checkins[0]?.guid, result.id)

        const cookieApi = yield* env.apiForCookie(yield* env.signIn(tenant))
        const usage = yield* cookieApi.usage.getOrganizationUsage({
          params: { organizationId: tenant.organizationId },
          query: { groupBy: ["outcome"] },
        })
        const byOutcome = new Map(
          usage.groups.flatMap((group) =>
            Option.isSome(group.outcome) ? [[group.outcome.value, group.totals] as const] : [],
          ),
        )
        assert.strictEqual(byOutcome.get("accepted"), 1)
        assert.strictEqual(byOutcome.get("filtered"), 2)
      }),
    )
  })
})
