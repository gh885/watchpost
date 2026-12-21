import { assert } from "@effect/vitest"
import { OrganizationUsageResponseSchema, ProjectUsageResponseSchema } from "@watchpost/contract"
import { configureProject } from "@watchpost/projects/db"
import { decodeJson, nowSeconds } from "@watchpost/testing/effect"
import { Effect, Option, Schema } from "effect"

import { buildEventEnvelope } from "../shared/envelope.ts"
import { EndToEndEnv, withEndToEnd } from "./harness.ts"

const RateLimitedProblemSchema = Schema.Struct({
  type: Schema.String,
  title: Schema.String,
  status: Schema.Literal(429),
  detail: Schema.String,
  limit: Schema.Int,
  retry_after: Schema.Int,
})

const quotaEnvelope = (eventId: string, timestamp: number): string =>
  buildEventEnvelope(eventId, {
    timestamp,
    level: "error",
    environment: "prod",
    message: { formatted: `quota probe ${eventId}` },
  })

const clientReportEnvelope = (quantity: number, reason: string): string =>
  `${JSON.stringify({})}\n${JSON.stringify({ type: "client_report" })}\n${JSON.stringify({ discarded_events: [{ reason, category: "error", quantity }] })}\n`

withEndToEnd(
  "跨应用闭环：小时配额 429、X-Sentry-Rate-Limits、client_report 与用量同源统计",
  (test) => {
    test.effect("超额返回 429 与限流头、不吞 client_report，项目级与组织级用量完全一致", () =>
      Effect.gen(function* () {
        const env = yield* EndToEndEnv
        const tenant = yield* env.provisionTenant()
        const client = env.forTenant(tenant)

        const configured = yield* configureProject({
          projectId: tenant.projectId,
          projectRoot: Option.none(),
          eventQuotaPerHour: Option.some(1),
          transactionQuotaPerHour: Option.none(),
        }).pipe(Effect.orDie)
        assert.isTrue(Option.isSome(configured))

        const now = yield* nowSeconds
        const acceptedId = "50000000000040008000000000000001"
        const limitedId = "50000000000040008000000000000002"

        const first = yield* client.sendEnvelope(quotaEnvelope(acceptedId, now))
        assert.strictEqual(first.status, 200, first.text)
        yield* client.waitForEvent(acceptedId, "配额内首条事件落库可读")

        const second = yield* client.sendEnvelope(quotaEnvelope(limitedId, now), {
          origin: "https://browser.example",
        })
        assert.strictEqual(second.status, 429, `超额请求应返回 429：${second.text}`)

        const problem = yield* decodeJson(RateLimitedProblemSchema, second.text)
        assert.strictEqual(problem.limit, 1)
        assert.isAbove(problem.retry_after, 0)

        const rateLimitHeader = second.headers.get("x-sentry-rate-limits")
        assert.isNotNull(rateLimitHeader)
        assert.match(rateLimitHeader, /^\d+:error:project:quota_exceeded$/u)

        const exposed = (second.headers.get("access-control-expose-headers") ?? "").toLowerCase()
        assert.isTrue(
          exposed.includes("x-sentry-rate-limits"),
          `CORS 应暴露 x-sentry-rate-limits，实际为：${exposed}`,
        )
        assert.strictEqual(
          (yield* client.fetch(`/events/${limitedId}`)).status,
          404,
          "被限流的事件不应入库",
        )

        const report = yield* client.sendEnvelope(clientReportEnvelope(3, "queue_overflow"))
        assert.strictEqual(
          report.status,
          200,
          `限流状态下 client_report 不应被吞掉：${report.text}`,
        )

        const projectUsage = yield* client.getJson(ProjectUsageResponseSchema, "/usage")
        assert.deepStrictEqual(projectUsage.quota, Option.some(1))
        const totals = projectUsage.buckets.reduce(
          (acc, bucket) => ({
            accepted: acc.accepted + bucket.accepted,
            rateLimited: acc.rateLimited + bucket.rate_limited,
            invalid: acc.invalid + bucket.invalid,
            clientDiscard: acc.clientDiscard + bucket.client_discard,
          }),
          { accepted: 0, rateLimited: 0, invalid: 0, clientDiscard: 0 },
        )
        assert.deepStrictEqual(totals, {
          accepted: 1,
          rateLimited: 1,
          invalid: 0,
          clientDiscard: 3,
        })

        const organizationUsage = yield* client.getJson(
          OrganizationUsageResponseSchema,
          `/api/organizations/${tenant.organizationId}/usage?groupBy=outcome`,
          { cookie: tenant.cookie },
        )
        const byOutcome = new Map(
          organizationUsage.groups.flatMap((group) =>
            Option.isSome(group.outcome) ? [[group.outcome.value, group.totals] as const] : [],
          ),
        )
        assert.strictEqual(byOutcome.get("accepted"), 1)
        assert.strictEqual(byOutcome.get("rate_limited"), 1)
        assert.strictEqual(byOutcome.get("client_discard"), 3)
      }),
    )
  },
)
