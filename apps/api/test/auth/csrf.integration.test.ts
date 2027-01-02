import { PATCH, TestAuth, expectStatus } from "@watchpost/testing/http"
import { TestDatabase, withTestPostgresLayer } from "@watchpost/testing/postgres"
import { Context, Effect, Layer } from "effect"

import { apiTestLayer } from "../api-server.ts"
import { createProject, provisionOwner, seedIssue } from "../tenant.ts"

const seedCsrf = Effect.gen(function* () {
  yield* (yield* TestDatabase).truncate
  const owner = yield* provisionOwner({
    email: "hardening-owner-a@watchpost.test",
    organization: "hardening-org-a",
    team: "alpha",
  })
  const project = yield* createProject(owner.organizationId, "hardening-a1", [owner.teamId])
  const issue = yield* seedIssue(project.projectId, 901)
  return { owner, project, issue }
})

class CsrfFixture extends Context.Service<CsrfFixture, Effect.Success<typeof seedCsrf>>()(
  "watchpost/api/test/CsrfFixture",
) {}

withTestPostgresLayer(
  "API CSRF 防护",
  apiTestLayer,
  (suite) => {
    suite.layer(Layer.effect(CsrfFixture, seedCsrf))(
      "Cookie 写请求校验 Origin 与 Sec-Fetch-Site",
      (test) => {
        test.effect(
          "Cookie 写请求携带未受信任 Origin 或 cross-site Sec-Fetch-Site 必须 403，同源放行",
          () =>
            Effect.gen(function* () {
              const { baseUrl } = yield* TestAuth
              const { owner, project, issue } = yield* CsrfFixture
              const assign = (headers: Readonly<Record<string, string>>) =>
                PATCH(`/api/${project.projectId}/issues/${issue}/assignee`, {
                  cookie: owner.cookie,
                  headers,
                  body: { assigneeId: owner.userId },
                })

              yield* expectStatus(
                403,
                assign({ origin: "https://evil.example.com" }),
                "Cookie 写请求携带未受信任 Origin 必须被 CSRF 防护拒绝",
              )
              yield* expectStatus(
                403,
                assign({ "sec-fetch-site": "cross-site" }),
                "Cookie 写请求携带 cross-site Sec-Fetch-Site 必须被拒绝",
              )
              yield* expectStatus(
                200,
                assign({ origin: baseUrl, "sec-fetch-site": "same-origin" }),
                "同源 Cookie 写请求应放行",
              )
            }),
        )
      },
    )
  },
  { truncateEach: false },
)
