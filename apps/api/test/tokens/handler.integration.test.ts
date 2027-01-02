import { assert } from "@effect/vitest"
import { AUTH_SCOPE_VALUES } from "@watchpost/identity"
import { organizationMembers, provisionToken, teamMembers } from "@watchpost/identity/db"
import { Db } from "@watchpost/postgres"
import { DELETE, GET, PATCH, POST, expectStatus, sendJson } from "@watchpost/testing/http"
import { TestDatabase, withTestPostgresLayer } from "@watchpost/testing/postgres"
import { and, eq } from "drizzle-orm"
import { Context, Effect, Layer, Option, Redacted, Schema } from "effect"

import { apiClient, apiTestLayer, expectMatrixStatus, type MatrixCase } from "../api-server.ts"
import {
  createProject,
  createTeam,
  issueToken,
  provisionOwner,
  registerMember,
  seedIssue,
} from "../tenant.ts"

const SAMPLE_SHA1 = "da39a3ee5e6b4b0d3255bfef95601890afd80709"

const SAMPLE_RULE = {
  name: "角色校验规则",
  condition: { type: "new_issue" },
  throttleSeconds: 60,
  enabled: true,
  actions: [],
} as const

const AssembleResponseSchema = Schema.Struct({
  state: Schema.String,
  missingChunks: Schema.Array(Schema.String),
})

const assembleBody = (projectSlug: string) => ({
  checksum: SAMPLE_SHA1,
  chunks: [SAMPLE_SHA1],
  projects: [projectSlug],
})

const seedTokens = Effect.gen(function* () {
  yield* (yield* TestDatabase).truncate
  const orgA = yield* provisionOwner({
    email: "owner-tok@example.com",
    organization: "org-tok-a",
    team: "team-a1",
  })
  const teamA2 = yield* createTeam(orgA.organizationId, "team-a2")
  const orgB = yield* provisionOwner({
    email: "owner-tok-b@example.com",
    organization: "org-tok-b",
    team: "team-b1",
  })
  const projA1 = yield* createProject(orgA.organizationId, "app-1", [orgA.teamId])
  const projA2 = yield* createProject(orgA.organizationId, "app-2", [teamA2])
  const projB1 = yield* createProject(orgB.organizationId, "app-b", [orgB.teamId])
  const issueA1 = yield* seedIssue(projA1.projectId, 20)
  const memberInA1 = yield* registerMember({
    email: "self-member@example.com",
    organizationId: orgA.organizationId,
    role: "member",
    teamIds: [orgA.teamId],
  })
  const adminInA1 = yield* registerMember({
    email: "demote-me@example.com",
    organizationId: orgA.organizationId,
    role: "admin",
    teamIds: [orgA.teamId],
  })
  const orgReadOnlyToken = yield* issueToken({
    name: "限项目只读组织令牌",
    organization: orgA.organizationSlug,
    scopes: ["event:read", "project:read", "alert:read"],
    projectIds: [projA1.projectId],
  })
  const assemblePath = `/api/0/organizations/${orgA.organizationSlug}/artifactbundle/assemble/`
  return {
    orgA,
    orgB,
    projA1,
    projA2,
    projB1,
    issueA1,
    memberInA1,
    adminInA1,
    orgReadOnlyToken,
    assemblePath,
  }
})

type TokenSeed = Effect.Success<typeof seedTokens>

class TokenFixture extends Context.Service<TokenFixture, TokenSeed>()(
  "watchpost/api/test/TokenFixture",
) {}

const ORGANIZATION_TOKEN_MATRIX: readonly MatrixCase<TokenSeed>[] = [
  {
    expected: 200,
    method: "GET",
    path: (f) => `/api/${f.projA1.projectId}/issues`,
    reason: "白名单内项目可读",
  },
  {
    expected: 403,
    method: "GET",
    path: (f) => `/api/${f.projA2.projectId}/issues`,
    reason: "限定项目白名单的组织 token 不可访问同组织其他项目",
  },
  {
    expected: 403,
    method: "GET",
    path: (f) => `/api/${f.projB1.projectId}/issues`,
    reason: "组织 token 不可跨组织访问",
  },
  {
    expected: 403,
    method: "PATCH",
    path: (f) => `/api/${f.projA1.projectId}/issues/${f.issueA1}`,
    body: () => ({ status: "resolved" }),
    reason: "只读组织 token 不得写 Issue",
  },
]

withTestPostgresLayer(
  "API 令牌",
  apiTestLayer,
  (suite) => {
    suite.layer(Layer.effect(TokenFixture, seedTokens))("令牌权限边界与降权收紧", (test) => {
      test.effect.each(ORGANIZATION_TOKEN_MATRIX)(
        "组织只读 token：$reason（$method -> $expected）",
        (check) =>
          Effect.flatMap(TokenFixture, (fixture) =>
            expectMatrixStatus(check, fixture, { bearer: fixture.orgReadOnlyToken.token }),
          ),
      )

      test.effect("组织 token 不可具备写 scope，个人 token 的项目白名单约束 assemble 授权", () =>
        Effect.gen(function* () {
          const { orgA, projA1, projA2, assemblePath } = yield* TokenFixture

          yield* Effect.flip(
            provisionToken({
              name: "非法可写组织令牌",
              email: Option.none(),
              organization: Option.some(orgA.organizationSlug),
              scopes: ["event:write"],
              projectIds: [],
              expiresInDays: Option.none(),
            }),
          )

          const unrestrictedOwnerToken = yield* issueToken({
            name: "全项目个人令牌",
            email: orgA.email,
            scopes: AUTH_SCOPE_VALUES,
          })
          const assembleUnrestricted = yield* sendJson(
            AssembleResponseSchema,
            POST(assemblePath, {
              bearer: unrestrictedOwnerToken.token,
              body: assembleBody(projA1.slug),
            }),
          )
          assert.strictEqual(assembleUnrestricted.status, 200)
          assert.strictEqual(assembleUnrestricted.body.state, "not_found")

          const restrictedOwnerToken = yield* issueToken({
            name: "仅 A1 个人令牌",
            email: orgA.email,
            scopes: AUTH_SCOPE_VALUES,
            projectIds: [projA1.projectId],
          })
          yield* expectStatus(
            403,
            POST(assemblePath, {
              bearer: restrictedOwnerToken.token,
              body: assembleBody(projA2.slug),
            }),
          )
        }),
      )

      test.effect("成员降权或移出团队后，既有高权限个人 token 立即按新角色与团队交集收紧", () =>
        Effect.gen(function* () {
          const db = yield* Db
          const { orgA, projA1, projA2, issueA1, adminInA1, assemblePath } = yield* TokenFixture

          const demotedToken = yield* issueToken({
            name: "降权前高权限令牌",
            email: adminInA1.email,
            scopes: [
              "project:read",
              "project:write",
              "event:read",
              "event:write",
              "alert:read",
              "alert:write",
            ],
          })

          const demotedApi = yield* apiClient({ bearer: demotedToken.token })
          const beforeDemote = yield* demotedApi.alerts.createAlertRule({
            params: { projectId: projA1.projectId },
            payload: { ...SAMPLE_RULE, actions: [] },
          })
          assert.isDefined(beforeDemote.id, "降权前 admin 令牌可创建告警规则")
          yield* expectStatus(
            403,
            POST(assemblePath, { bearer: demotedToken.token, body: assembleBody(projA2.slug) }),
            "admin 不在 A2 所属 team 时，即使全项目 token 也不可对 A2 发起 assemble",
          )

          yield* db
            .update(organizationMembers)
            .set({ role: "member" })
            .where(
              and(
                eq(organizationMembers.organizationId, orgA.organizationId),
                eq(organizationMembers.userId, adminInA1.userId),
              ),
            )
            .pipe(Effect.orDie)

          yield* expectStatus(
            403,
            POST(`/api/${projA1.projectId}/alert-rules`, {
              bearer: demotedToken.token,
              body: SAMPLE_RULE,
            }),
            "降权为 member 后，旧令牌的 alert:write 必须立即失效",
          )
          yield* expectStatus(
            403,
            POST(assemblePath, { bearer: demotedToken.token, body: assembleBody(projA1.slug) }),
            "降权为 member 后，旧令牌的 project:write 必须立即失效",
          )
          yield* expectStatus(
            200,
            PATCH(`/api/${projA1.projectId}/issues/${issueA1}`, {
              bearer: demotedToken.token,
              body: { status: "resolved" },
            }),
            "降权为 member 后，角色交集内保留的 event:write 仍可使用",
          )

          yield* db
            .delete(teamMembers)
            .where(eq(teamMembers.userId, adminInA1.userId))
            .pipe(Effect.orDie)

          yield* expectStatus(
            403,
            GET(`/api/${projA1.projectId}/issues`, { bearer: demotedToken.token }),
            "移出 team 后，同一旧令牌连只读接口也必须立即返回 403",
          )
        }),
      )

      test.effect(
        "个人令牌自助管理仅认会话 Cookie，拒绝 Bearer 自我续命、跨权绑项目与跨人吊销",
        () =>
          Effect.gen(function* () {
            const { orgA, projA1, projA2, projB1, memberInA1 } = yield* TokenFixture

            const validCreateBody = {
              name: "自助令牌",
              scopes: ["event:read"] as const,
              projectIds: [projA1.projectId],
            }
            const memberApi = yield* apiClient({ cookie: memberInA1.cookie })
            const issued = yield* memberApi.tokens.createToken({
              payload: {
                name: validCreateBody.name,
                scopes: [...validCreateBody.scopes],
                projectIds: [...validCreateBody.projectIds],
              },
            })
            const issuedToken = Redacted.value(issued.token)

            yield* expectStatus(
              403,
              GET("/api/tokens", { cookie: memberInA1.cookie, bearer: issuedToken }),
              "携带 Bearer 时必须拒绝列举 token",
            )
            yield* expectStatus(
              403,
              POST("/api/tokens", {
                cookie: memberInA1.cookie,
                bearer: issuedToken,
                body: validCreateBody,
              }),
              "携带 Bearer 时禁止签发新 token",
            )
            yield* expectStatus(
              403,
              DELETE(`/api/tokens/${issued.tokenId}`, {
                cookie: memberInA1.cookie,
                bearer: issuedToken,
              }),
              "携带 Bearer 时禁止吊销 token",
            )
            yield* expectStatus(
              403,
              POST("/api/tokens", {
                cookie: memberInA1.cookie,
                body: {
                  name: "越权团队项目令牌",
                  scopes: ["event:read"],
                  projectIds: [projA2.projectId],
                },
              }),
              "member 不得为非所属 team 的项目签发令牌",
            )
            yield* expectStatus(
              403,
              POST("/api/tokens", {
                cookie: orgA.cookie,
                body: {
                  name: "跨组织项目令牌",
                  scopes: ["event:read"],
                  projectIds: [projB1.projectId],
                },
              }),
              "不得为他组织项目签发个人令牌",
            )

            const ownerApi = yield* apiClient({ cookie: orgA.cookie })
            const crossRevoke = yield* ownerApi.tokens.revokeToken({
              params: { tokenId: issued.tokenId },
            })
            assert.isFalse(crossRevoke.deleted, "用户 A 不可吊销用户 B 的个人令牌")

            yield* expectStatus(
              200,
              GET(`/api/${projA1.projectId}/issues`, { bearer: issuedToken }),
              "他人尝试吊销后，原个人令牌必须仍然有效",
            )
          }),
      )
    })
  },
  { truncateEach: false },
)
