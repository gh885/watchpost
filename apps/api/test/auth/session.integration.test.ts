import { assert } from "@effect/vitest"
import { authTokens } from "@watchpost/identity/db"
import { Db } from "@watchpost/postgres"
import { expectStatus, GET } from "@watchpost/testing/http"
import { TestDatabase, withTestPostgresLayer } from "@watchpost/testing/postgres"
import { eq, sql } from "drizzle-orm"
import { Context, Effect, Layer } from "effect"

import { apiClient, apiTestLayer } from "../api-server.ts"
import { createProject, issueToken, provisionOwner } from "../tenant.ts"

const seedAuth401 = Effect.gen(function* () {
  yield* (yield* TestDatabase).truncate
  const owner = yield* provisionOwner({
    email: "owner-401@example.com",
    organization: "org-auth-401",
    team: "core",
  })
  const project = yield* createProject(owner.organizationId, "web", [owner.teamId])
  return { owner, project }
})

type Auth401Seed = Effect.Success<typeof seedAuth401>

class Auth401Fixture extends Context.Service<Auth401Fixture, Auth401Seed>()(
  "watchpost/api/test/Auth401Fixture",
) {}

const ANONYMOUS_401_PATHS: readonly {
  readonly label: string
  readonly path: (fixture: Auth401Seed) => string
}[] = [
  { label: "/api/:projectId/issues", path: (f) => `/api/${f.project.projectId}/issues` },
  { label: "/api/:projectId/alert-rules", path: (f) => `/api/${f.project.projectId}/alert-rules` },
  { label: "/api/:projectId/keys", path: (f) => `/api/${f.project.projectId}/keys` },
  { label: "/api/:projectId/usage", path: (f) => `/api/${f.project.projectId}/usage` },
  {
    label: "/api/projects?organizationId",
    path: (f) => `/api/projects?organizationId=${f.owner.organizationId}`,
  },
  {
    label: "/api/organizations/:orgId/usage",
    path: (f) => `/api/organizations/${f.owner.organizationId}/usage`,
  },
  { label: "/api/tokens", path: () => "/api/tokens" },
  {
    label: "/api/0/organizations/:slug/chunk-upload/",
    path: (f) => `/api/0/organizations/${f.owner.organizationSlug}/chunk-upload/`,
  },
]

withTestPostgresLayer(
  "API 认证",
  apiTestLayer,
  (suite) => {
    suite.layer(Layer.effect(Auth401Fixture, seedAuth401))(
      "未认证请求与无效、禁用、过期、已吊销 Bearer token 一律返回 401",
      (test) => {
        test.effect.each(ANONYMOUS_401_PATHS)("匿名访问 $label 返回 401", (entry) =>
          Effect.gen(function* () {
            const fixture = yield* Auth401Fixture
            const path = entry.path(fixture)
            yield* expectStatus(401, GET(path))
          }),
        )

        test.effect("匿名访问不存在的项目与组织返回 401 而非 404，防止枚举", () =>
          Effect.gen(function* () {
            yield* expectStatus(401, GET("/api/999999999/issues"))
            yield* expectStatus(
              401,
              GET("/api/organizations/019845e1-682f-4b02-a706-3b2422d13e99/usage"),
            )
          }),
        )

        test.effect("无效、禁用、过期与已吊销 Bearer token 一律返回 401", () =>
          Effect.gen(function* () {
            const db = yield* Db
            const { owner, project } = yield* Auth401Fixture
            const issuesPath = `/api/${project.projectId}/issues`

            yield* expectStatus(
              401,
              GET(issuesPath, { bearer: "nonexistent-token-value" }),
              "不存在的 token 必须返回 401",
            )

            const disabledToken = yield* issueToken({
              name: "禁用令牌",
              email: owner.email,
              scopes: ["event:read"],
              projectIds: [project.projectId],
            })
            yield* db
              .update(authTokens)
              .set({ enabled: false })
              .where(eq(authTokens.id, disabledToken.tokenId))
              .pipe(Effect.orDie)
            yield* expectStatus(
              401,
              GET(issuesPath, { bearer: disabledToken.token }),
              "已禁用 token 必须返回 401",
            )

            const expiredToken = yield* issueToken({
              name: "过期令牌",
              email: owner.email,
              scopes: ["event:read"],
              projectIds: [project.projectId],
              expiresInDays: 1,
            })
            yield* db
              .update(authTokens)
              .set({ expiresAt: sql`now() - interval '1 minute'` })
              .where(eq(authTokens.id, expiredToken.tokenId))
              .pipe(Effect.orDie)
            yield* expectStatus(
              401,
              GET(issuesPath, { bearer: expiredToken.token }),
              "已过期 token 必须返回 401",
            )

            const revokedToken = yield* issueToken({
              name: "吊销令牌",
              email: owner.email,
              scopes: ["event:read"],
              projectIds: [project.projectId],
            })
            const ownerApi = yield* apiClient({ cookie: owner.cookie })
            const revokeRes = yield* ownerApi.tokens.revokeToken({
              params: { tokenId: revokedToken.tokenId },
            })
            assert.isTrue(revokeRes.deleted)

            yield* expectStatus(
              401,
              GET(issuesPath, { bearer: revokedToken.token }),
              "已吊销 token 必须立即返回 401",
            )
          }),
        )
      },
    )
  },
  { truncateEach: false },
)
