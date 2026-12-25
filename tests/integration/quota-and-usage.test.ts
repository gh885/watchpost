import { assert } from "@effect/vitest"
import { RateLimited } from "@watchpost/contract"
import { decodeJson, nowSeconds } from "@watchpost/testing/effect"
import { Effect, Option } from "effect"

import {
  buildClientReportEnvelope,
  buildEventEnvelope,
  makeEventId,
  messagePayload,
} from "../shared/envelope.ts"
import { sumUsageBuckets } from "../shared/usage.ts"
import { EndToEndEnv, withEndToEnd } from "./harness.ts"

withEndToEnd(
  "跨应用闭环：小时配额 429、X-Sentry-Rate-Limits、client_report 与用量同源统计",
  (test) => {
    test.effect("超额返回 429 与限流头、不吞 client_report，项目级与组织级用量完全一致", () =>
      Effect.gen(function* () {
        const env = yield* EndToEndEnv
        const tenant = yield* env.provisionTenant({ eventQuotaPerHour: 1 })
        const client = yield* env.forTenant(tenant)

        const now = yield* nowSeconds
        const acceptedId = makeEventId(0x501)
        const limitedId = makeEventId(0x502)

        yield* client.sendEventOk(
          buildEventEnvelope(
            acceptedId,
            messagePayload({ timestamp: now, formatted: `quota probe ${acceptedId}` }),
          ),
        )
        yield* client.waitForEvent(acceptedId, "配额内首条事件落库可读")

        const second = yield* client.sendEnvelope(
          buildEventEnvelope(
            limitedId,
            messagePayload({ timestamp: now, formatted: `quota probe ${limitedId}` }),
          ),
          { origin: "https://browser.example" },
        )
        assert.strictEqual(second.status, 429, `超额请求应返回 429：${second.text}`)

        const problem = yield* decodeJson(RateLimited, second.text)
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
        const limitedErr = yield* Effect.flip(
          client.api.events.getEvent({
            params: { projectId: tenant.projectId, eventId: limitedId },
          }),
        )
        assert.strictEqual(limitedErr._tag, "NotFoundError", "被限流的事件不应入库")

        yield* client.sendEventOk(
          buildClientReportEnvelope([{ reason: "queue_overflow", category: "error", quantity: 3 }]),
        )

        const projectUsage = yield* client.api.usage.getUsage({
          params: { projectId: tenant.projectId },
          query: {},
        })
        assert.deepStrictEqual(projectUsage.quota, Option.some(1))
        assert.deepStrictEqual(sumUsageBuckets(projectUsage.buckets), {
          accepted: 1,
          rateLimited: 1,
          invalid: 0,
          clientDiscard: 3,
        })

        const cookieApi = yield* env.apiForCookie(yield* env.signIn(tenant))
        const organizationUsage = yield* cookieApi.usage.getOrganizationUsage({
          params: { organizationId: tenant.organizationId },
          query: { groupBy: ["outcome"] },
        })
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
