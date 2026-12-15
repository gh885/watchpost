import { assert } from "@effect/vitest"
import { configureProject } from "@watchpost/projects/db"
import { DateTime, Effect, Option, Schema } from "effect"

import { EndToEndEnv, waitUntil, withEndToEnd } from "./harness.ts"

const RateLimitedProblemSchema = Schema.Struct({
  type: Schema.String,
  title: Schema.String,
  status: Schema.Literal(429),
  detail: Schema.String,
  limit: Schema.Int,
  retry_after: Schema.Int,
})

const ProjectUsageResponseSchema = Schema.Struct({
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

const OrganizationUsageResponseSchema = Schema.Struct({
  groups: Schema.Array(
    Schema.Struct({
      outcome: Schema.OptionFromNullOr(Schema.String),
      totals: Schema.Int,
    }),
  ),
})

const stringifyJson = (value: unknown): string => JSON.stringify(value)

const buildEventEnvelope = (eventId: string, timestamp: number): string =>
  `${stringifyJson({ event_id: eventId })}\n${stringifyJson({ type: "event" })}\n${stringifyJson({
    event_id: eventId,
    timestamp,
    level: "error",
    environment: "prod",
    message: { formatted: `quota probe ${eventId}` },
  })}\n`

const buildClientReportEnvelope = (quantity: number, reason: string): string =>
  `${stringifyJson({})}\n${stringifyJson({ type: "client_report" })}\n${stringifyJson({
    discarded_events: [{ reason, category: "error", quantity }],
  })}\n`

withEndToEnd(
  "跨应用闭环：小时配额 429、X-Sentry-Rate-Limits、client_report 与用量同源统计",
  (test) => {
    test.effect("超额返回 429 与限流头、不吞 client_report，项目级与组织级用量完全一致", () =>
      Effect.gen(function* () {
        const env = yield* EndToEndEnv
        const tenant = yield* env.provisionTenant()
        const authHeaders = { authorization: `Bearer ${tenant.token}` }

        const configured = yield* configureProject({
          projectId: tenant.projectId,
          projectRoot: Option.none(),
          eventQuotaPerHour: Option.some(1),
        }).pipe(Effect.orDie)
        assert.isTrue(Option.isSome(configured))

        const now = DateTime.toEpochMillis(yield* DateTime.now) / 1000
        const acceptedId = "50000000000040008000000000000001"
        const limitedId = "50000000000040008000000000000002"

        const first = yield* env.relayFetch(`/api/${tenant.projectId}/envelope/`, {
          method: "POST",
          headers: {
            "content-type": "application/x-sentry-envelope",
            "x-sentry-auth": `Sentry sentry_version=7, sentry_key=${tenant.publicKey}`,
          },
          body: buildEventEnvelope(acceptedId, now),
        })
        assert.strictEqual(first.status, 200, first.text)

        yield* waitUntil(
          "配额内首条事件落库可读",
          Effect.gen(function* () {
            const response = yield* env.apiFetch(`/api/${tenant.projectId}/events/${acceptedId}`, {
              headers: authHeaders,
            })
            return response.status === 200 ? Option.some(true) : Option.none()
          }),
        )

        const second = yield* env.relayFetch(`/api/${tenant.projectId}/envelope/`, {
          method: "POST",
          headers: {
            origin: "https://browser.example",
            "content-type": "application/x-sentry-envelope",
            "x-sentry-auth": `Sentry sentry_version=7, sentry_key=${tenant.publicKey}`,
          },
          body: buildEventEnvelope(limitedId, now),
        })
        assert.strictEqual(second.status, 429, `超额请求应返回 429：${second.text}`)

        const problem = yield* Schema.decodeEffect(Schema.fromJsonString(RateLimitedProblemSchema))(
          second.text,
        ).pipe(Effect.orDie)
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

        const missingLimited = yield* env.apiFetch(`/api/${tenant.projectId}/events/${limitedId}`, {
          headers: authHeaders,
        })
        assert.strictEqual(missingLimited.status, 404, "被限流的事件不应入库")

        const reportResponse = yield* env.relayFetch(`/api/${tenant.projectId}/envelope/`, {
          method: "POST",
          headers: {
            "content-type": "application/x-sentry-envelope",
            "x-sentry-auth": `Sentry sentry_version=7, sentry_key=${tenant.publicKey}`,
          },
          body: buildClientReportEnvelope(3, "queue_overflow"),
        })
        assert.strictEqual(
          reportResponse.status,
          200,
          `限流状态下 client_report 不应被吞掉：${reportResponse.text}`,
        )

        const projectUsage = yield* env.apiJson(
          ProjectUsageResponseSchema,
          `/api/${tenant.projectId}/usage`,
          { headers: authHeaders },
        )
        assert.deepStrictEqual(projectUsage.quota, Option.some(1))
        const projectTotals = projectUsage.buckets.reduce(
          (acc, bucket) => ({
            accepted: acc.accepted + bucket.accepted,
            rateLimited: acc.rateLimited + bucket.rate_limited,
            invalid: acc.invalid + bucket.invalid,
            clientDiscard: acc.clientDiscard + bucket.client_discard,
          }),
          { accepted: 0, rateLimited: 0, invalid: 0, clientDiscard: 0 },
        )
        assert.deepStrictEqual(projectTotals, {
          accepted: 1,
          rateLimited: 1,
          invalid: 0,
          clientDiscard: 3,
        })

        const orgUsage = yield* env.apiJson(
          OrganizationUsageResponseSchema,
          `/api/organizations/${tenant.organizationId}/usage?groupBy=outcome`,
          { headers: { cookie: tenant.cookie } },
        )
        const byOutcome = new Map<string, number>()
        for (const group of orgUsage.groups) {
          if (Option.isSome(group.outcome)) {
            byOutcome.set(group.outcome.value, group.totals)
          }
        }
        assert.strictEqual(byOutcome.get("accepted"), 1)
        assert.strictEqual(byOutcome.get("rate_limited"), 1)
        assert.strictEqual(byOutcome.get("client_discard"), 3)
      }),
    )
  },
)
